# Поворот

Мобильное PWA для iPhone. Поиск, дороги и автомобильные маршруты используют данные OpenStreetMap. Кнопка «Поехали» запускает навигацию по геопозиции устройства. Крепкая лексика 18+ включена по умолчанию.

## Запуск

Нужны Node.js 20.19+ или 22.12+ и npm.

```sh
npm ci
npm run dev
```

Для установки PWA соберите приложение и откройте предпросмотр.

```sh
npm run build
npm run preview
```

Предпросмотр на компьютере доступен на http://localhost:4173. Vite сохраняет готовую сборку в `dist/`.

## Установка на iPhone

1. Разместите содержимое `dist/` на статическом хостинге с HTTPS. Откройте этот адрес в Safari на iPhone.
2. Нажмите «Поделиться» → «На экран “Домой”» → «Добавить». Если Safari показывает переключатель «Открывать как веб‑приложение», включите его.
3. Откройте «Поворот» с экрана «Домой». Разрешите геопозицию при первом запросе. В профиле можно проверить озвучку. Если iPhone не озвучивает русские реплики, проверьте установленный русский голос в настройках универсального доступа устройства.

HTTPS нужен для геолокации и service worker. Обычный HTTP-адрес компьютера в локальной сети позволяет посмотреть интерфейс на телефоне. После первого запуска production-сборка кэширует интерфейс, иконки и фотографии подборки. Для тайлов карты, поиска, маршрутов и погоды нужен интернет.

## Навигация

1. Нажмите кнопку маршрута слева внизу карты. Задайте точки через поиск или карту. Если выбрана только конечная точка, нажмите «Маршрут от меня».
2. Выберите вариант и нажмите «Поехали». По мере поступления координат экран показывает текущую позицию, оставшийся путь и следующий манёвр. При отклонении от маршрута приложение запрашивает новый путь у OSRM.
3. Держите приложение открытым для обновления геопозиции. Кнопки справа переключают звук и обзор маршрута. Крестик рядом со временем прибытия завершает навигацию.

Текст манёвров собирается из данных OSRM и русского словаря. Добавки выбираются алгоритмом и озвучиваются средствами устройства. Голосовой поиск появляется при поддержке Speech Recognition в браузере.

## Источники и настройки

- **Карта.** MapLibre GL JS, векторные тайлы OpenFreeMap и данные [OpenStreetMap](https://www.openstreetmap.org/copyright). Ночная тема адаптирована из [OpenFreeMap Liberty](https://openfreemap.org/quick_start/). Лицензия стиля в [public/licenses/openfreemap-liberty.txt](public/licenses/openfreemap-liberty.txt). Для Яндекс Карт требуется собственный ключ и подходящая лицензия. [Условия Яндекс Карт](https://yandex.ru/legal/maps_api/ru/).
- **Поиск.** [Публичный Photon](https://photon.komoot.io/) подходит для небольшой демонстрации. Для собственного экземпляра задайте базовый адрес в `VITE_PHOTON_URL`.
- **Маршруты.** [Публичный OSRM FOSSGIS](https://routing.openstreetmap.de/about.html). Для другого экземпляра задайте полный префикс маршрута `VITE_OSRM_URL`, например `https://example.org/route/v1/driving`. В приложение включены ограничение частоты запросов и ссылка «Исправить карту».
- **Погода.** [Open-Meteo](https://open-meteo.com/en/terms) с бесплатным некоммерческим API. `VITE_WEATHER_URL` принимает URL совместимого эндпоинта с текущей температурой, кодом погоды и скоростью ветра. Задавайте значения в `.env.local` перед сборкой.
- **Фотографии.** Снимки подборки уменьшены и кадрируются в карточках. При открытии результатов поиска приложение показывает фото, если в данных объекта доступна связанная фотография Wikimedia Commons.
  - Усачёвский рынок — Артём Светлов. [Снимок](https://commons.wikimedia.org/wiki/File:Moscow_Usachevsky_market_2024-10_1729187534.webp) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  - Парк «Зарядье» — Bestalex. [Снимок](https://commons.wikimedia.org/wiki/File:Moscow._Floating_bridge_in_Zaryadye_Park.jpg) · [CC0](https://creativecommons.org/publicdomain/zero/1.0/).
  - ВДНХ — Gennady Grachev. [Снимок](https://commons.wikimedia.org/wiki/File:Moscow,_Main_Gate_of_the_VDNKh_(22160019302).jpg) · [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/).
  - Москва-Сити — Юрий Д.К. [Снимок](https://commons.wikimedia.org/wiki/File:Moscow_City_at_evening.jpg) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  - Третьяковская галерея — Soghomon Matevosyan. [Снимок](https://commons.wikimedia.org/wiki/File:Государственная_Третьяковская_галерея_SM_01.jpg) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
  - Даниловский рынок — Andrey Filippov 安德烈. [Снимок](https://commons.wikimedia.org/wiki/File:Danilovsky_Market,_Moscow,_Russia_(38901412360).jpg) · [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/).
  - Парк Горького — A.Savin, Wikipedia. [Снимок](https://commons.wikimedia.org/wiki/File:Moscow_Gorky_Park_entrance.jpg) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
  - Большой театр — Юрий Д.К. [Снимок](https://commons.wikimedia.org/wiki/File:Moscow_-_2026_-_Facade_of_the_Bolshoi_Theatre.jpg) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Пробки отображаются демонстрационным слоем. Такси рассчитывает примерную стоимость. «Спросить AI» распознаёт категории локальными правилами. В разделе транспорта можно найти станции.
