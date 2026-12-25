# Route planner

**English** | [Tiếng Việt](README.vi.md)

Enter up to 10 places, and the page works out the best order to visit them, then opens Google Maps for directions. It is plain HTML, CSS and JavaScript, and works without an API key or a payment card.

The interface is in Vietnamese. This guide gives each label with its meaning.

<img src="docs/desktop.jpg" alt="A route with 5 places on a computer" width="800">

## How to use it

### 1. Add places

<img src="docs/search.jpg" alt="Search results for a hospital" width="280"> <img src="docs/quick-picks.jpg" alt="Current location and saved places, shown when the search box is tapped" width="280">

Add 2 to 10 places in any of these ways:

- **Search by name:** type a name or address and pick a result. If no suggestions appear, press the magnifying glass.
- **Saved places:** tap the search box, or tap a coloured chip just below it.
- **Pin on the map:** press and hold a point (on a computer, right-click).
- **Paste coordinates:** for example `10.7725, 106.698`, or a full Google Maps link.
- **Current location:** press the round location button on the map and allow location access. It becomes the starting point and does not follow you as you move; press again to refresh it. Computers have no GPS, so the position can be far off.

### 2. Save places you visit often

<img src="docs/save.jpg" alt="Dialog for naming a place and choosing an icon" width="280">

Press the star next to a place, name it, choose an icon and press **Lưu** (Save). The icons are Nhà (Home), Công ty (Work), Ăn uống (Food), Mua sắm (Shopping), Trường học (School) and Khác (Other). Saved places appear as chips below the search box and come first in search results, with or without Vietnamese accents. To change a name or icon, unsave the place and save it again.

### 3. Choose how to travel

<img src="docs/places.jpg" alt="The list of places before sorting" width="280"> <img src="docs/options.jpg" alt="Vehicle, priority, start and end options" width="280">

Drag the bottom panel up to see the options:

- **Phương tiện** (Vehicle): Xe máy (Motorbike) or Ô tô (Car).
- **Ưu tiên** (Priority): Nhanh nhất (Fastest) or Ngắn nhất (Shortest).
- **Xuất phát từ** (Start from): the first place to visit.
- **Kết thúc ở** (End at): let the page choose (**Đâu cũng được**, Anywhere), return to the start, or pick a place.

### 4. Sort the route and go

<img src="docs/route.jpg" alt="The sorted route with total time and distance" width="280">

1. Press **Sắp xếp lộ trình** (Sort route). Places are numbered in visiting order, with the time and distance of each leg.
2. Turn on location on your phone and press **Bắt đầu đi** (Start). Google Maps takes you from where you are to the starting point first, then through the places in order.
3. Press **Xem trước** (Preview) to only look at the route from the starting point itself.

The total time and distance are counted from the starting point. They leave out the trip from where you are to that point.

If Google Maps opens in a phone browser and some stops are missing, open **Google Maps thiếu điểm dừng?** (Stops missing in Google Maps?) and follow the route in parts.

### 5. Come back later

The route and saved places are kept in your browser, so they are still there when you reopen the page. They do not sync to other devices, and clearing browser data removes them.

## If a place cannot be found

Search uses OpenStreetMap data, which can lack house numbers and small shops. The quickest fix is to pin the point on the map. You can also copy coordinates from Google Maps and paste them into the search box:

- Computer: right-click the place, then click the coordinates to copy them.
- Phone: press and hold the map to drop a pin, then copy the coordinates.

Full place links (`google.com/maps/place/...`) also work. Short `maps.app.goo.gl` links cannot be read.

## What "best" means

The algorithm (Held-Karp) always finds the order with the smallest total, based on OpenStreetMap road times and distances. The figures ignore traffic and can differ from Google Maps. "Shortest" uses the length of the suggested route between each pair of places.

## Deploy to Vercel

1. Push this folder to a GitHub repository. It can be private.
2. Sign in to [vercel.com](https://vercel.com) with GitHub, choose **Add New > Project** and select the repository.
3. Under **Environment Variables**, add `TRACKASIA_KEY` with your key as the value. Skip this step if you do not use TrackAsia.
4. Press **Deploy**. The build settings are already in `vercel.json`.

After that, every push to `main` updates the site. If you change the key, go to **Deployments** and choose **Redeploy** so the site picks it up.

## Run locally with a key

1. Open `.env` (copy it from `.env.example` if it does not exist) and set `TRACKASIA_KEY=your-key`.
2. Run `node build.mjs` to create `config.js`, then reload the page.

## TrackAsia (optional)

`.env` and `config.js` are in `.gitignore`, so Git does not upload them. The page runs entirely in the browser, though, so the key is still in the published `config.js` and anyone who inspects the site can read it. If the TrackAsia key page (the **Bảo mật** button) lets you restrict domains, enter `YOUR-PROJECT.vercel.app`. Leave automatic top-up off.

- Base map: free (under 200,000 tiles).
- Place search: 15 VND per search, only when you press **Tìm bằng TrackAsia** (Search with TrackAsia) at the end of the results.
- Sorting the route does not use TrackAsia, so it costs nothing.

Prices are from TrackAsia's price table, December 2026.

## Services used

| Task | Service |
|---|---|
| Suggestions while typing | Photon (komoot) |
| Search button or Enter | Nominatim, following its [usage policy](https://operations.osmfoundation.org/policies/nominatim/): at most 1 request per second, no suggestions while typing |
| Times, distances and the line on the map | Valhalla (FOSSGIS) |
| Map images | OpenStreetMap, shown with Leaflet |
| Fallback, or places more than 100 km apart | OSRM, car data only |

These are community servers, suitable for personal use, with no uptime guarantee. The places you enter are sent to them for the calculations.
