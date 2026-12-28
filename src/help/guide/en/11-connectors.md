# Connectors: your accounts and your servers

Polis works with no account at all, on open data. If you have access to a map provider, or if your school runs a map server, a connector adds their backgrounds to the map.

## What it is for, and what it does not change {#connectors-why}

A connector puts another background under your layers: a more recent photo, a quieter plan, your own map drawn in Mapbox Studio, or the plan your school publishes.

> A background is for looking. It changes neither the analyses, nor the PLU rules, nor the model. It does not go into boards or documents: most providers limit printing.

## Link an account {#connectors-account}

1. Above the map, open « Autres… » (Others), then « Gérer les connecteurs… » (Manage connectors). The same page opens from the « Fichier » (File) menu.
2. Choose a provider and follow « Obtenir une clé » (Get a key). You create the account on its site, with your own address.
3. Paste the key in its field, then « Enregistrer et essayer » (Save and try). Polis asks for one image and says whether the key is accepted.
4. Go back to the map: its backgrounds are in « Autres… ».

**Mapbox.** Take the public token, which starts with `pk.`. Polis refuses the secret token, which starts with `sk.`: it gives too many rights. If you restrict the token to certain addresses, add the one of Polis, given by the error message.

**Your Mapbox Studio map.** Once the key is saved, paste the address of your map, in the form `mapbox://styles/name/identifier`. A map made with Mapbox's “Standard” style cannot be shown this way.

The usual mistake is to share one key with a whole class: all requests add up on the same account, and the free part can run out in one session.

## Providers with a free part {#connectors-free}

Read on the providers' sites on 28 December 2026. They change: check them before you create an account.

| Provider | Free part | Bank card | Good to know |
|---|---|---|---|
| [Mapbox](https://www.mapbox.com/pricing) | 200,000 map images a month | To be checked when signing up | Billed beyond that |
| [MapTiler](https://www.maptiler.com/cloud/pricing/) | 100,000 requests and 5,000 sessions a month | No | Non-commercial use, printing up to A4 |
| [ArcGIS Location Platform](https://location.arcgis.com/pricing/) | 2,000,000 map images a month | To be checked when signing up | Billed beyond that if you turn it on |
| [CARTO](https://carto.com/basemaps) | 5,000,000 images a month | No | Non-commercial use, teaching is named |
| [TomTom](https://developer.tomtom.com/pricing) | 200,000 map images a month | No | |
| [Stadia Maps](https://stadiamaps.com/pricing/) | 200,000 credits a month, one per image | No | Non-commercial use, separate licence for printing |
| [Thunderforest](https://www.thunderforest.com/pricing/) | 150,000 map images a month | To be checked when signing up | Backgrounds for transport and cycling |
| [Geoapify](https://www.geoapify.com/pricing/) | 3,000 credits a day, that is 12,000 images | No | Counted by the day |
| [HERE](https://www.here.com/get-started/pricing) | 30,000 map images a month | Yes | Billed beyond that |

These nine providers have their place in the « Connecteurs » page.

### Other services that are free for a school {#connectors-others}

- [Copernicus Data Space](https://dataspace.copernicus.eu/): images from the European satellites, 10,000 requests a month with a free account. A WMS service created in that account is linked like a server, see below.
- [Google Earth Engine](https://earthengine.google.com/noncommercial/): free for teaching and research, with a monthly allowance of computing. Polis does not link to it: it is programmed in its own editor.
- [Planet](https://www.planet.com/industries/education-and-research/): satellite images for universities, on application.

### What about Google Earth {#connectors-google-earth}

Google Earth shows its own [data layers](https://developers.google.com/maps/documentation/earth/available-data-layers?hl=en): land cover, population, slopes, temperatures. They are viewed in the Google Earth application; Google does not mention a service to show them elsewhere. So Polis does not link to them.

For a single parcel they are also coarse in France: 10 to 128 metres for images, the postal code for population and trees. Land parcels and zoning do not cover France there. They remain useful to place a site in its region.

## The counter and its limit {#connectors-limit}

Polis counts each image asked of a provider and stops at the limit of the month. At first this limit is half of the free part. Change it in the « Connecteurs » page, under « Limite d’images par mois » (Images per month, at most).

The counter only knows this computer. The true total, and any bill, are in your account with the provider: set a limit there too when it allows it.

## Link a server of your school {#connectors-server}

Under « Vos serveurs » (Your servers), two types are understood.

| Type | Address to give | Then |
|---|---|---|
| WMS service | The address of the service, without the request | « Ajouter » (Add), then « Lire les couches » (Read the layers) and choose one |
| Tiles | An address that contains `{z}`, `{x}` and `{y}`: XYZ, WMTS or ArcGIS Server | « Ajouter »: it is tried at once |

For ArcGIS Server, the address ends with `/MapServer/tile/{z}/{y}/{x}`. Tiles must follow the usual grid of online maps (EPSG:3857).

Access can be open, by key, by token, or by name and password. Ask the person who runs the server which one to choose. Write the producer's credit: it is shown with the map.

Polis does not read vector data (WFS) yet. Nor can it go through a school's sign-in page.

## Where the keys go {#connectors-keys}

- On Windows, the system encrypts them for your account. On Mac and Linux, Polis only keeps them in memory: they must be given again at each start.
- They go neither into a `.polis` file nor into an export.
- A provider's key is sent to that provider only. It then sees which areas of the map you look at, as any map site does.
- The password of a server stays in Polis and is sent to that server only.
- A Polis shared on the network has no connectors: keys are personal.

« Effacer la clé » (Erase the key) removes it from this computer. To cancel it everywhere, delete it in your account too.

## When a background does not appear {#connectors-trouble}

| What you see | Likely cause | What to do |
|---|---|---|
| « refuse cette clé » (refuses this key) | Key copied wrongly, deleted, or restricted to other addresses | Copy it again, check the allowed addresses in your account |
| « ne répond pas à Polis » (does not answer Polis) | Connection lost, or the school network blocks the provider | Try « Plan IGN », then another network |
| « La limite du mois est atteinte » (Monthly limit reached) | The counter of Polis | Raise the limit if your account allows it |
| « Ce serveur n’a pas donné une image » (This server gave no image) | Wrong address or wrong layer | Read the layers again |
| « Le certificat de ce serveur n’est pas valable » (Invalid certificate) | Internal server with no recognised certificate | Ask the IT department |
