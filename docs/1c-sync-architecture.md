# Модель данных и процесс синхронизации с 1С (Складариум PWA)

Документ описывает состав данных, последовательность обмена и отказоустойчивость между **1С:Управление торговлей 11.5**, корпоративным шлюзом **Mobile Gateway** (PostgreSQL 16 + FastAPI) и мобильным приложением **Складариум PWA**.

Авторы: **Доненко Илья** и **Gemini**.

Все контракты ниже соответствуют схеме `openapi.json` мобильного API-шлюза.

---

## 1. Какие данные участвуют в синхронизации

Обмен разделён на **2 контура**, чтобы остатки/каталог работали мгновенно (и даже при кратковременных потерях Wi-Fi), а деньги и бонусы никогда не устаревали.

### Контур А — Регулярная синхронизация (кэшируемые данные)

| Сущность | Поле батча / схема OpenAPI | Ключевые поля | Назначение в приложении |
|---|---|---|---|
| **Магазины** | `stores[]` (`WebhookStoreIn`) | `id`*, `code`*, `name`*, `address`, `phone`, `working_hours`, `is_active` | Список филиалов сети, выбор «Моего магазина», часы работы и кнопка звонка `tel:` |
| **Номенклатура (модели)** | `products[]` (`WebhookProductIn`) | `id`*, `article`*, `name`*, `brand`, `gender`, `season`, `color`, `material`, `price`, `old_price`, `description`, `is_active` | Карточки каталога, быстрый поиск, фильтры по полу/сезону, скидки |
| **Остатки и штрихкоды** | `stock[]` (`WebhookStockIn`) | `product_id`*, `store_id`*, `size`*, `characteristic_id`, `barcode`, `qty_available`, `qty_free` | Матрица «склады × размеры», расчёт резерва (`qty_available - qty_free`), поиск коробки по ШК |
| **Цены** | `prices[]` (`WebhookPriceIn`) | `product_id`*, `price`*, `old_price` | Быстрое обновление ценников и акций без повторной выгрузки всей карточки |
| **Фотографии** | `images[]` (`WebhookImageIn`) | `product_id`*, `data_base64`*, `filename`, `content_type`, `sha256`, `sort_order`, `is_main` | Галерея модели; дедупликация по `sha256` экономит трафик и диск |

*\* Обязательные поля схемы.*

### Контур Б — Только онлайн-запросы (НЕ синхронизируются в кэш)

| Сущность | Эндпоинт | Почему не кэшируется |
|---|---|---|
| **Бонусный баланс** | `GET /api/v1/bonus/balance?query=...` | Персональные данные и актуальные баллы — защита от двойного списания |
| **Подарочные сертификаты** | `GET /api/v1/cards/nominal?barcode=...` | Номинал и факт погашения проверяются строго в реальном времени |

---

## 2. Архитектура и поток данных

```mermaid
flowchart LR
  OneC["1С УТ 11.5 (План обмена)"]
  GW["Mobile Gateway (FastAPI + PostgreSQL 16)"]
  SW["Service Worker (Медиа-кэш)"]
  PWA["Складариум PWA (Телефон продавца)"]
  LS["localStorage (Каталог + магазины)"]

  OneC -->|"POST /api/v1/webhooks/1c/sync (дельта каждые 1-5 мин)"| GW
  OneC -->|"POST /api/v1/webhooks/1c/full-reconcile (ночная сверка)"| GW
  GW -->|"GET /api/v1/stores, /catalog"| PWA
  GW -->|"GET /api/v1/media/{id}"| SW
  SW --> PWA
  PWA <--> LS
  PWA -.->|"Онлайн: /bonus/balance, /cards/nominal"| GW
```

---

## 3. Пошаговый процесс обмена

```mermaid
sequenceDiagram
  participant OneC as 1С УТ 11.5
  participant GW as Mobile Gateway (БД)
  participant PWA as Складариум PWA

  Note over OneC,GW: 1. Инкрементальный дельта-обмен (каждые 1-5 мин)
  OneC->>GW: POST /api/v1/webhooks/1c/sync (batch_id, изменения)
  GW->>GW: Проверка X-Webhook-Secret и идемпотентный UPSERT
  GW->>GW: Дедупликация фото по SHA-256
  GW-->>OneC: 200 OK (sync_id, stores/products/sizes/prices/images счётчики)

  Note over OneC,GW: 2. Ночная полная сверка (1 раз в сутки)
  OneC->>GW: POST /api/v1/webhooks/1c/full-reconcile (active_product_ids)
  GW->>GW: Обнуление пропавших остатков, деактивация снятых моделей
  GW-->>OneC: 200 OK (zeroed_stock_count, deactivated_products_count)

  Note over GW,PWA: 3. Чтение на телефоне продавца
  PWA->>GW: GET /api/v1/stores и GET /api/v1/catalog?limit=100
  GW-->>PWA: Актуальные остатки и цены
  PWA->>PWA: Обновление localStorage кэша
  Note over PWA: При обрыве Wi-Fi на 10с — каталог и поиск работают из кэша
```

### Ключевые гарантии процесса
1. **Идемпотентность:** поле `batch_id` позволяет 1С безопасно повторять отправку батча при обрыве связи — дубликатов не создаётся.
2. **Разделение свободного остатка и резерва:** `qty_available` — всего на складе, `qty_free` — доступно к продаже. Резерв всегда равен `qty_available - qty_free`.
3. **Экономия трафика на фото:** если `sha256` изображения уже есть в БД, шлюз не сохраняет его повторно (`images_deduplicated`).
4. **Чистота каталога:** ночной `full-reconcile` с `deactivate_missing_products: true` сам скрывает снятые модели и обнуляет фантомные остатки.
5. **Безопасность:** секрет `X-Webhook-Secret` задаётся только в регламентном задании 1С и на шлюзе — в исходном коде PWA паролей и токенов нет.

---

## 4. Пример JSON-пакета (WebhookSyncRequest)

```json
{
  "batch_id": "2026-12-27T08:45:00Z-0042",
  "stores": [
    {
      "id": "store-nsk-mega",
      "code": "NSK-03",
      "name": "Кузина - СТЦ МЕГА",
      "address": "г. Новосибирск, ул. Ватутина, 107",
      "phone": "+7 (383) 200-10-03",
      "working_hours": "10:00-22:00",
      "is_active": true
    }
  ],
  "products": [
    {
      "id": "prod-005",
      "article": "KZ-FD-201",
      "name": "Челси кожаные Milano",
      "brand": "Kuzina",
      "gender": "female",
      "season": "demi-season",
      "color": "Черный",
      "material": "Натуральная кожа / байка",
      "price": 10990,
      "old_price": 12990,
      "is_active": true
    }
  ],
  "stock": [
    {
      "product_id": "prod-005",
      "store_id": "store-nsk-aura",
      "size": "37",
      "characteristic_id": "char-37",
      "barcode": "4600053702001",
      "qty_available": 3,
      "qty_free": 2
    }
  ],
  "prices": [
    { "product_id": "prod-005", "price": 10990, "old_price": 12990 }
  ],
  "images": []
}
```

### Пример ответа шлюза (WebhookSyncResponse)

```json
{
  "sync_id": "sync-8f3c1e",
  "status": "ok",
  "stores_upserted": 1,
  "products_upserted": 1,
  "sizes_upserted": 1,
  "prices_updated": 1,
  "images_saved": 0,
  "images_deduplicated": 0
}
```

---

## 5. Сравнение 3 каналов синхронизации (в Настройках)

| Критерий | Шлюз Webhook 1С (Дельта) *(рекомендуется)* | Веб-сервер 1С (HTTP / OData) | Яндекс.Диск (JSON-файл) |
|---|---|---|---|
| **Задержка остатков** | 1–5 мин (или сразу по событию в 1С) | Мгновенно, но зависит от скорости 1С | 15–60 мин (выгрузка файла) |
| **Нагрузка на 1С** | Минимальная (телефоны не ходят в 1С) | Высокая (каждый продавец грузит 1С) | Низкая |
| **Работа при падении 1С** | Каталог и остатки работают из БД/кэша | Не работает | Работает последний файл |
| **CORS / Настройка сети** | Проксируется шлюзом без проблем | Нужны CORS и публикация 1С | Часто нужен ручной импорт / серверный прокси |
| **Безопасность** | Нет паролей 1С на телефонах | Нужен временный токен/логин сессии | Публичная ссылка или OAuth-токен |
