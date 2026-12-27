# Перенос и автономный запуск Urbera PWA на другом устройстве

Этот комплект позволяет продолжить разработку приложения **полностью без доступа к офисному шлюзу `http://10.1.4.67:8086`**. В архив включены снимок тестовых данных (`mock-server/data/`), все 48 изображений моделей, локальный mock API сервер на чистом Node.js (без зависимостей) и вся история Git (в архиве `kuzina-pwa-portable.zip`).

## Требования

- **Node.js 20+** (проверено на Node `v24.21.0`)
- Интернет нужен **один раз** при первом `npm install`

## Быстрый старт (поднимает и локальный сервер, и PWA)

### Windows (в 1 клик)
- Дважды кликните **`start-local.bat`** (режим HTTP: `http://127.0.0.1:5173/`, mock API: `http://127.0.0.1:8086`)
- Для HTTPS (живая камера на телефоне по Wi-Fi):
  ```powershell
  .\start-local.ps1 -Https
  ```

### macOS / Linux
```bash
chmod +x start-local.sh
./start-local.sh
# или для HTTPS:
./start-local.sh --https
```

### Через npm (любая ОС)
```bash
npm install
npm run dev:local        # HTTP 5173 + локальный API 8086
# или:
npm run dev:local:https  # HTTPS 5174 + локальный API 8086
```

Запустить только локальный API сервер отдельно:
```bash
npm run mock:api
```

## Тестовые данные в комплекте (`mock-server/data/`)

| Тип | Файл | Примеры для проверки |
|---|---|---|
| **Сотрудники (вход)** | `src/features/auth/authStore.ts` | `Иванова Анна` (`S-101`, СТЦ МЕГА), `Петров Дмитрий` (`S-102`, ТРЦ Аура), `Сидорова Елена` (`S-103`, ТЦ Галерея), `Козлов Максим` (`S-104`, СТЦ МЕГА). **PIN:** любые 4 цифры (напр. `1234`) |
| **Магазины (3 точки)** | `mock-server/data/stores.json` | `store-nsk-mega`, `store-nsk-aura`, `store-nsk-gallery` |
| **Каталог (24 модели, 417 ШК)** | `mock-server/data/catalog.json` | `4600053702001` (Челси Milano, р. 37), `4600214302001` (Кеды Street One, р. 43) |
| **Изображения (48 SVG)** | `mock-server/data/media/` | Отдаются локально по `/api/v1/media/<id>` |
| **Подарочные сертификаты (4 шт.)** | `mock-server/data/certificates.json` | `2000000003001` (3 000 ₽), `2000000005001` (5 000 ₽), `2000000005002` (5 000 ₽), `2000000010001` (10 000 ₽) |
| **Бонусные карты (6 шт.)** | `mock-server/data/bonus-cards.json` | `+7 (913) 100-20-30` / `KZ-100001` (Gold, 1 450 бонусов), `+79131002033` / `KZ-100004` (0 бонусов) |
| **OpenAPI спецификация** | `mock-server/data/openapi.json` | Также доступна на `http://127.0.0.1:8086/openapi.json` |

### Что поддерживается локальным сервером (`mock-server/server.mjs`)
- `GET /healthz`, `GET /readyz`, `GET /openapi.json`
- `GET /api/v1/stores`
- `GET /api/v1/catalog` (фильтры `size`, `gender`, `season`, `store_id`, `search`, `in_stock_only`, `limit`, `offset`)
- `GET /api/v1/catalog/{product_id}`
- `GET /api/v1/media/{image_id}`
- `GET /api/v1/cards/nominal?barcode=...`
- `GET /api/v1/bonus/balance?query=...` (понимает телефон в любом формате, `KZ-...`, штрихкод)
- `POST /api/v1/webhooks/1c/sync` и `POST /api/v1/webhooks/1c/full-reconcile` (обновляют состояние в памяти)

## Возврат к офисному шлюзу и обновление снимка

- **Работа с реальным офисным сервером:** просто запускайте обычный `npm run dev` или `npm run dev:http` (по умолчанию проксирует на `http://10.1.4.67:8086`), либо поменяйте URL в приложении **«Настройки → Сервер и подключение»**.
- **Обновить тестовые данные из офиса:**
  ```bash
  npm run mock:export
  # или с другим адресом шлюза:
  GATEWAY_URL=http://192.168.1.10:8086 npm run mock:export
  ```

## Работа с Git после распаковки `kuzina-pwa-portable.zip`

В архиве `kuzina-pwa-portable.zip` сохранена полная локальная папка `.git` со всеми коммитами ветки `main` и настроенным `origin` (`https://github.com/swdoner23-ship-it/kuzina-pwa.git`). После распаковки можно сразу выполнять `git status`, `git log`, `git commit` и `git push -u origin main`.
