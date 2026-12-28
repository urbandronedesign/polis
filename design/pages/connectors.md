# Connectors

Backgrounds from the person's own accounts (Mapbox, MapTiler, ArcGIS…) or servers (WMS, tiles). Code: `src/connectors/`, `server/connectors.ts`.

- **« Autres… »** beside the backgrounds of the map: the short list. **« Gérer les connecteurs… »** and the « Fichier » menu: the page.
- For looking only. They feed no analysis and no PLU rule, and go into no board or document: most providers limit printing.
- **Providers of the catalogue are asked directly by the page**: MapTiler and Stadia forbid any program in between. The key is
  kept by the local server, encrypted; it enters each address as the request leaves (`transformRequest`), so it is never in the map's style.
- **The person's own servers are asked by the local server**, by tile number only. Its secret never reaches the page. No redirection.
- Every image asked of a provider is counted; the first limit is half of the free part.
- Credits, and the logo where a provider asks for it, stay on the map unchanged.
- Absent from a shared Polis: keys are personal.
- Free parts and conditions: `src/connectors/providers.ts`, with the date they were read, and the guide's chapter 11. Change both together.

Not done: vector data (WFS, ArcGIS features), Google Earth Engine (needs Google's own sign-in). Google Earth's data layers have no
service to show them elsewhere, and are coarse in France (10 to 128 m, postal codes).
