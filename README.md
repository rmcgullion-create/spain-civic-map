# spain-civic-map
Interactive mobile and web app for Spain showing manifestation locations, street closures, and alternative routes.

**Mapa Cívico** is a static Progressive Web App with no build step. It runs in any modern browser and can be installed on a phone's home screen.

## Features

- **Dark-themed map** with six categories: protests (✊, with march routes), blocked roads (dashed orange), open stores, closed stores, natural disasters and warnings. Things happening now pulse and show a *Live* badge.
- **Filters** by type and time window (now / today / next 7 days / all), with a list you can tap to jump to an event.
- **Safe routing**: pick a start and destination (address search, tap the map, or GPS) and a mode (car / bike / walk). The app requests routes plus alternatives, checks each one against protests, blocked roads and natural disasters active in the next 3 hours, and when every option is affected it builds **detours** around the disruption. Routes are ranked by number of conflicts, then travel time.
- **Report** an item in any category by tapping the map. Reports are saved on the device only.
- **Spanish / English** interface and offline support for the app shell and visited map tiles.

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Any static host works, GitHub Pages included: enable Pages on this branch, root folder (`.nojekyll` is already in place).

## iPhone app (App Store)

The `ios/` folder is an Xcode project generated with [Capacitor](https://capacitorjs.com) that wraps the web app. On a Mac with Xcode and Node.js installed:

```bash
npm install
npm run ios     # copies the web app into the project and opens Xcode
```

In Xcode, select the **App** target, open **Signing & Capabilities**, choose your Apple Developer team, then press Run. The bundle ID is `com.mapacivico.app` (change it in `capacitor.config.json` and in Xcode before the first upload if you want a different one). Run `npm run ios` again after any change to the web files.

The Premium button is hidden inside the native app, because App Store subscriptions must use Apple's In-App Purchase.

## Subscription

The ★ button opens a Premium screen (3 €/month). To start taking payments, create a 3 €/month subscription plan in a PayPal Business account and paste its subscribe link into `paymentLink` in `js/config.js`. Until then the button reads "available soon". Set the plan's return URL to the site URL plus `?subscribed=1` to show a thank-you message.

No feature is locked behind the subscription yet: checking who has paid requires user accounts and a server, which this static app does not have.

## Data

The bundled events in `js/data.js` are **demo data**, with dates generated relative to the current time. To use real data, set `REMOTE_URL` in `js/data.js` to a JSON file or endpoint that returns an array of events:

```json
[
  {
    "id": "mad-123",
    "type": "closure",
    "title": "Corte de Gran Vía",
    "description": "…",
    "city": "Madrid",
    "start": "2026-11-24T09:00:00+01:00",
    "end": "2026-11-24T21:00:00+01:00",
    "path": [[40.4234, -3.7122], [40.4200, -3.7058]],
    "radius": 30
  }
]
```

`type` is one of `demonstration`, `closure`, `store_open`, `store_closed`, `disaster`, `warning`. Stores have no `start`/`end` (optional `hours` text instead). Use `point` (`[lat, lng]`) for a gathering point and/or `path` for a march route or closed street. `radius` is the disruption buffer in metres.

Possible real sources include city open-data portals (for example the Madrid and Barcelona traffic-incident feeds), DGT DATEX II incidents, and Government Delegation announcements.

## Third-party services

| Purpose | Service |
|---|---|
| Map tiles | OpenStreetMap tile servers, no API key. Dark style is a CSS filter; a light style is switchable, top right |
| Routing | FOSSGIS OSRM (`routing.openstreetmap.de`) |
| Address search | Nominatim |

These public services have fair-use policies. For heavy traffic, run your own instances or use a commercial provider by changing the URLs in `js/app.js` and `js/routing.js`.

Leaflet 1.9.4 is vendored in `vendor/leaflet` (BSD-2-Clause) and Leaflet.markercluster 1.5.3 in `vendor/markercluster` (MIT).
