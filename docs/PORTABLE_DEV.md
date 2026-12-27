# Автономный запуск и локальный тестовый сервер

Этот комплект позволяет запускать и разрабатывать приложение **автономно**, без подключения к внешнему API-серверу. В проект включены снимок демонстрационных данных (`mock-server/data/`), 48 изображений моделей, локальный mock API сервер на чистом Node.js (без внешних зависимостей) и скрипты быстрого старта.

## Требования

- **Node.js 20+**
- Интернет нужен **один раз** для первичного `npm install`

## Быстрый старт (поднимает и mock API, и PWA)

### Windows
- Дважды кликните **`start-local.bat`** (HTTP: `http://127.0.0.1:5173/`, локальный API: `http://127.0.0.1:8086`)
- Для HTTPS (потоковая камера на телефоне по Wi-Fi):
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

Запустить только локальный API-сервер отдельно:
```bash
npm run mock:api
```

## Тестовые данные в комплекте (`mock-server/data/`)

| Тип | Файл | Примеры для проверки |
|---|---|---|
| **Сотрудники (вход)** | `src/features/auth/authStore.ts` | `Иванова Анна` (`S-101`), `Петров Дмитрий` (`S-102`), `Сидорова Елена` (`S-103`), `Козлов Максим` (`S-104`). **PIN:** любые 4 цифры (напр. `1234`) |
| **Магазины (3 точки)** | `mock-server/data/stores.json` | `store-nsk-mega`, `store-nsk-aura`, `store-nsk-gallery` |
| **Каталог (24 модели, 417 ШК)** | `mock-server/data/catalog.json` | `4600053702001` (Челси Milano, р. 37), `4600214302001` (Кеды Street One, р. 43) |
| **Изображения (48 SVG)** | `mock-server/data/media/` | Отдаются локально по `/api/v1/media/<id>` |
| **Подарочные сертификаты (4 шт.)** | `mock-server/data/certificates.json` | `2000000003001` (3 000 ₽), `2000000005001` (5 000 ₽), `2000000005002` (5 000 ₽), `2000000010001` (10 000 ₽) |
| **Бонусные карты (6 шт.)** | `mock-server/data/bonus-cards.json` | `+7 (913) 100-20-30` / `KZ-100001` (Gold, 1 450 бонусов), `+79131002033` / `KZ-100004` (0 бонусов) |
| **OpenAPI спецификация** | `mock-server/data/openapi.json` | Также доступна на `http://127.0.0.1:8086/openapi.json` |

### Поддерживаемые эндпоинты (`mock-server/server.mjs`)
- `GET /healthz`, `GET /readyz`, `GET /openapi.json`
- `GET /api/v1/stores`
- `GET /api/v1/catalog` (фильтры `size`, `gender`, `season`, `store_id`, `search`, `in_stock_only`, `limit`, `offset`)
- `GET /api/v1/catalog/{product_id}`
- `GET /api/v1/media/{image_id}`
- `GET /api/v1/cards/nominal?barcode=...`
- `GET /api/v1/bonus/balance?query=...` (понимает телефон в любом формате, `KZ-…`, штрихкод)
- `POST /api/v1/webhooks/1c/sync` и `POST /api/v1/webhooks/1c/full-reconcile` (обновляют данные в памяти)

## Подключение к внешнему API-серверу и обновление снимка

- **Работа с внешним сервером:** задайте `VITE_API_TARGET` (см. `.env.example`) при запуске `npm run dev` / `npm run dev:http`, либо укажите URL в приложении **«Настройки → Сервер и подключение»**.
- **Обновить тестовые данные с внешнего сервера:**
  ```bash
  GATEWAY_URL=http://<host>:8086 npm run mock:export
  ```

## Работа с Git после распаковки переносимого архива

В полном архиве `skladarium-portable.zip` сохранена папка `.git` с историей коммитов ветки `main`. После распаковки можно сразу выполнять `git status`, `git log`, `git commit` и `git push -u origin main`.
