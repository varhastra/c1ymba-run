# C1YMBA RUN

2D-платформер для Telegram Mini App. Беги, перепрыгивай камни, соревнуйся в рейтинге!

## Запуск локально

```bash
cd c1ymba-run
npx serve .
```

Откройте `http://localhost:3000` в браузере. Пробел или тап — прыжок.

## Онлайн-таблица лидеров (Supabase)

1. Создайте проект на [supabase.com](https://supabase.com)
2. В SQL Editor выполните:

```sql
CREATE TABLE c1ymba_scores (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nickname TEXT NOT NULL,
  score INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE c1ymba_scores ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read scores"
  ON c1ymba_scores FOR SELECT USING (true);

CREATE POLICY "Anyone can insert scores"
  ON c1ymba_scores FOR INSERT WITH CHECK (true);
```

3. Скопируйте URL и anon key в `config.js`:

```js
window.C1YMBA_CONFIG = {
  SUPABASE_URL: 'https://xxxxx.supabase.co',
  SUPABASE_ANON_KEY: 'your-anon-key',
  TABLE_NAME: 'c1ymba_scores',
};
```

Без Supabase рейтинг сохраняется локально в браузере.

## Публикация в Telegram

### 1. Хостинг

Загрузите файлы на GitHub Pages, Netlify или Vercel. Пример для GitHub Pages:

- Репозиторий → Settings → Pages → Source: main branch
- URL: `https://yourusername.github.io/c1ymba-run/`

### 2. Telegram Bot + Mini App

1. Создайте бота через [@BotFather](https://t.me/BotFather)
2. `/newapp` — создайте Mini App, укажите URL хостинга
3. `/setmenubutton` — добавьте кнопку «Играть» с URL Mini App
4. Опционально: `/setdescription` и `/setname` для бота

### 3. Проверка

Откройте бота в Telegram, нажмите кнопку Mini App. Игра должна загрузиться с заставкой и меню.

## Механика

| Параметр | Значение |
|----------|----------|
| Базовая скорость | 1.0 |
| Ускорение | +0.1 каждые 10 сек |
| Очки | 1 очко/сек + 3 за каждый перепрыгнутый камень |
| Прыжок | Тап / клик / пробел |
| Проигрыш | Столкновение с камнем |

## Структура

```
c1ymba-run/
├── index.html    — страница Mini App
├── style.css     — стили
├── config.js     — настройки Supabase
├── game.js       — логика игры
└── README.md
```

Создано VarHastra в Cursor.
