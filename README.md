# spain-civic-map
Interactive mobile and web app showing natural disasters, warnings, blocked roads, protests and alternative routes on a world map. Road and weather detail currently covers Spain.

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

The map shows **live official data** from `data/events.json`, which `scripts/update-data.js` rebuilds from:

- **DGT** road incidents (DATEX II feed): full road closures become *blocked roads*; rockfalls, floods and fires become *natural disasters*; accidents, obstacles, fog, ice and similar become *warnings*. Routine lane-level roadworks are skipped.
- **AEMET** weather warnings (via the MeteoAlarm feed), grouped per province. Red-level warnings are shown as *natural disasters*.
- **Worldwide natural disasters:** earthquakes of magnitude 4.5+ from the last 3 days (**USGS**), floods, wildfires, tropical cyclones and volcanoes (**GDACS**), and severe storms and other natural events (**NASA EONET**). These pins mark an approximate centre and do not affect route planning.

- **Europe:** national weather warnings for 37 countries via MeteoAlarm. The feeds give area names but no coordinates, so warnings are grouped per country and phenomenon and pinned near the country's centre, with the affected areas listed.
- **United States:** National Weather Service alerts of Severe or Extreme severity, pinned at the alert outline's centre or the state's centre.

Road incidents cover Spain only; other countries need their own national feeds. Brazil's weather service (INMET) is not connected yet. Search, routing and the map itself work worldwide.

The workflow `.github/workflows/update-data.yml` runs the script every 30 minutes and commits the result. GitHub only runs scheduled workflows from the repository's **default branch**, so it starts once this code is merged there. To refresh by hand: `node scripts/update-data.js`.

Protests and store status have no official feed; those categories show user reports only. If the data file can't be loaded, the app falls back to the demo events in `js/data.js`.

## Third-party services

| Purpose | Service |
|---|---|
| Map tiles | OpenStreetMap tile servers, no API key. Dark style is a CSS filter; a light style is switchable, top right |
| Routing | FOSSGIS OSRM (`routing.openstreetmap.de`) |
| Address search | Nominatim |

These public services have fair-use policies. For heavy traffic, run your own instances or use a commercial provider by changing the URLs in `js/app.js` and `js/routing.js`.

Leaflet 1.9.4 is vendored in `vendor/leaflet` (BSD-2-Clause) and Leaflet.markercluster 1.5.3 in `vendor/markercluster` (MIT).

## Licence

© 2026 Ryan McGullion. All rights reserved. See `LICENSE`.
