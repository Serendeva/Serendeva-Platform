# Third-party notices

Séréndeva's own code is proprietary (`LICENSE`). It uses the software, models, data and fonts below under their own licences. This list is kept by hand; where a licence was not checked it says so.

## Data

| What | Where it is used | Licence | What we must do |
|---|---|---|---|
| Weather forecasts from **MET Norway** (Locationforecast) | Outfit suggestions for a calendar event (`apps/api/src/modules/outfit/integrations/`) | Creative Commons Attribution 4.0 (CC BY 4.0) and the Norwegian Licence for Open Government Data | Credit MET Norway wherever its data is shown; send a User-Agent that names the app and a contact (set `WEATHER_USER_AGENT`) |

> Weather data from the Norwegian Meteorological Institute (MET Norway), licensed CC BY 4.0.

## Fonts

| Font | Used in | Licence |
|---|---|---|
| **Playfair Display** | web app and mobile app headings | SIL Open Font License 1.1 |
| **Inter** | web app and mobile app text | SIL Open Font License 1.1 |

## Models of the AI worker (repository `Serendeva-AI`)

| Model | Use | Status | Licence |
|---|---|---|---|
| **FashionCLIP** | garment classification | adapter in the AI repository | MIT |
| **U2-Net** | background removal | planned | Apache-2.0 |

Models that are **not** in use and whose licence would not allow it: IDM-VTON (CC BY-NC-SA, non-commercial) is only a candidate for a later try-on provider.

## Images

The three photographs in `apps/web/public/landing/` are used on the marketing page. **Their source and licence are not recorded in this repository.** Until that is written down here, do not reuse them.

## Software dependencies

The npm packages this project installs are under their own licences, recorded in each package. `pnpm licenses list` prints them; `docs/DEPENDENCY_AUDIT.md` tracks their security advisories.
