<p align="center"><img src="docs/icon.png" width="96" alt="Liry Code"></p>
<h1 align="center">Liry Code</h1>
<p align="center">ИИ-агент для программирования на Android. Чат с Лири, терминал, файлы, голос и локальное Linux-окружение — прямо на телефоне.</p>

## Liry Code 2.5 redesign

<p align="center">
  <a href="https://raw.githubusercontent.com/lovereplit-bit/OCM/main/docs/2.5/Liry-Code-2.5.mp4">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/2.5/Liry-Code-2.5.jpg">
      <img src="docs/2.5/Liry-Code-2.5.webp" width="720" alt="From OpenCode Mobile to Liry Code 2.5 — redesigned chat, live activity, voice and themes">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://raw.githubusercontent.com/lovereplit-bit/OCM/main/docs/2.5/Liry-Code-2.5.mp4"><strong>Скачать видео с русской озвучкой</strong></a> · 43 секунды · 1080p · MP4
</p>

## Возможности

- **Чат с агентом.** Агент читает и правит файлы, запускает команды и тесты. Ход работы виден в окне «Что делает Лири».
- **Лири.** Анимированный маскот: следит за вводом, занимается своими делами, когда вы заняты, и засыпает, если долго тихо.
- **Голосовой режим.** Офлайн-голос на устройстве, 3D-шар и фон из точек.
- **Linux на телефоне.** Окружение Ubuntu запускается внутри приложения, root не нужен.
- **Модели.** Бесплатные и подписочные модели, свои провайдеры, общий API для команды, локальные модели на устройстве.
- **Лента.** Новости проекта с публикацией для администраторов.
- **Светлая и тёмная тема.** По умолчанию авто: днём светлая, с 21:00 до 7:00 тёмная. Акцентный цвет настраивается.
- **Каталог тем.** 1100+ готовых палитр, редактор своих тем с живым предпросмотром, импорт/экспорт JSON.
- **Графы проекта.** Редактор сценариев с блоками и связями, снимки и реализация выбранных блоков агентом.
- **Телефон под управлением агента.** Accessibility-сервис: тапы, свайпы, текст, скриншоты, «see» через зрение.
- **WARP и сеть.** Cloudflare WARP (WireGuard/HTTP/SOCKS5/Psiphon) для внешних запросов при локальном ядре.
- **Удалённая сборка.** Токены GitHub Actions, GitLab CI, Bitbucket, CircleCI, Azure, Codemagic, Bitrise, GCB.
- **Локальные модели.** Каталог GGUF-моделей с фильтром по RAM и установкой в один тап.
- **Поделиться в Liry.** Текст и файлы из других приложений попадают во вложения чата.
- **Резервные копии и чекпоинты.** Автобэкап профиля, профили восстановления, чекпоинты репозитория.
- **Виджеты и уведомления.** Быстрые действия, статус ядра, строка быстрого запроса, уведомления с действиями.

## Установка

Скачайте `Liry-Code-<версия>-<сборка>.apk` из [Releases](https://github.com/lovereplit-bit/OCM/releases/latest).
Нужен Android 10 или новее, 64-битный процессор ARM, около 1 ГБ свободного места.

## Сборка

```bash
node tests/unit.js     # проверки интерфейса
bash tests/run.sh      # сквозные тесты в Chromium
```

Полная сборка APK идёт в GitHub Actions (`.github/workflows/build.yml`).
Серверная часть (лента и общий API на Cloudflare Workers) лежит в `cloudflare/hub`, инструкция в `cloudflare/hub/README.md`.

## Лицензия

MIT, см. [LICENSE](LICENSE). Сторонние компоненты перечислены в [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

[Telegram](https://t.me/OpenCodeMob)
