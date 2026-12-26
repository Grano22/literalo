# 046 Captions and protocol components

Status — Implemented

## Request

Components on the board get a switch that shows their caption. The ribbon behind the caption can have a color, which can be changed later, and the caption can be at the top or at the bottom. Many components are missing, such as WebSocket, SSE, SSO, WebTransport, WebRTC, HTTP long polling, HTTP, RPC and MQTT. As many as possible should be covered.

## Who and why

People who draw architecture diagrams. How two services talk to each other is often the most important part of such a diagram.

## Acceptance criteria

- [x] While choosing a component, people decide whether its caption is shown, where it is and which color its ribbon has. The next components look the same.
- [x] All three can be changed later, for one or for several objects at once. Pictures have the same options.
- [x] A hidden caption keeps its words, so it can be shown again and agents can still read the name.
- [x] Letters on a ribbon are dark or white, whichever can be read, unless they have a color of their own.
- [x] A caption at the top does not lie below the toolbar of the selection. A click on a caption selects its object.
- [x] The saved picture shows captions and ribbons the same way.
- [x] There are components for protocols, sign-in, patterns, data formats and devices, and more products. All that were named in the request are among them.
- [x] The search also finds long names and usual other names, such as “server-sent events” for SSE.

## Decisions and open questions

- Icons without a name get the name of the icon as their caption when it is switched on.
- Names of protocols, formats and products are proper names and stay as they are. Patterns and devices are words and can be translated.
- Protocols without a free logo are own tiles: a free glyph on a colored square.

## Verification

- `bun test ./tests/captions.test.mjs`: places, colors, clicks, hidden captions, the saved picture, and the components that were asked for.
- `bun test ./tests/icons.test.mjs`: every component has its icon.
- `npm test`: the options before and after adding a component, in Chrome.
- Gaps: only Chrome.

## Learned

People search for a component by any of its names, so a list needs more words than it shows.
