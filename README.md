# Music Assistant Card for Home Assistant

A compact now-playing card for Home Assistant, converted from the Kiosk Satellite Music card. It has player tabs, album artwork, title and track details, a seek bar, shuffle / previous / play-pause / next / repeat controls, a volume slider with step buttons, an Up next queue, and a programmable Browse button. Everything is configured from the visual card editor.

## Features

- **Player tabs** — add any Home Assistant `media_player` entities from the visual editor; reorder them, optionally override their labels, and choose a default player. With one player the tab bar is hidden. With no players the card is blank.
- **Artwork background** — reads the current artwork's colours in the browser and tints the card gradient to match, crossfading when the track changes. Falls back to the default gradient when artwork is missing or blocks canvas colour sampling.
- **Controls** — play/pause, previous, next, shuffle, repeat (off → all → one), seek bar with elapsed/total times, volume slider and configurable step buttons.
- **Up next** — shows the next tracks from the selected player's Music Assistant queue (`music_assistant.get_queue`). Click a row to play it: uses `music_assistant.play_queue_item` when available (newer Home Assistant), otherwise falls back to `media_player.play_media` with `enqueue: play`.
- **Programmable Browse button** — choose its label and any Home Assistant action in the visual editor: more-info (default, opens the selected player), toggle, navigate, URL, perform-action, or none. Standard confirmation text is supported.
- **Visual editor** — every setting is editable in the Home Assistant card editor. The editor uses the standard `ha-form` entity picker and `ui_action` action editor.

## Requirements

- Home Assistant. Tested against Home Assistant 2026.12.2.
- Music Assistant integration in Home Assistant for Music Assistant players and the Up next queue (`music_assistant.get_queue`). Basic controls work on any `media_player` entity.
- Queue item clicking with `play_queue_item` needs a Home Assistant release that exposes that service (newer than 2026.12.2); on older releases the card falls back to `media_player.play_media`.

## Installation

### Manual

1. Copy `music-assistant-card.js` to `/config/www/` on your Home Assistant server.
2. In Home Assistant go to **Settings → Dashboards → Resources → Add resource**.
3. URL: `/local/music-assistant-card.js`; Resource type: **JavaScript module**.
4. Hard-refresh the dashboard (or restart Home Assistant if needed).
5. Edit a dashboard, choose **Add card**, search for **Music Assistant Card**, then edit the card and add players under **Players**.

### HACS (as a custom repository, once published)

Add this folder as a HACS custom repository of type **Dashboard** if you publish it as its own repository. The root contains `hacs.json` and `music-assistant-card.js`.

## Card settings

All settings are available in the visual editor.

| Setting | Default | What it does |
| --- | --- | --- |
| `players` | `[]` | Players shown as tabs. Each row picks a `media_player` entity and an optional label. The card is blank until at least one player is added. |
| `default_player` | first player | Player selected when the card loads. |
| `height` | `480` | Card height in pixels (300–1200). |
| `show_volume` | `true` | Show the volume slider and step buttons when the player reports a volume. |
| `volume_step` | `5` | Percent changed by the volume −/+ buttons (1–25). |
| `show_up_next` | `true` | Show the Up next sidebar. |
| `up_next_count` | `4` | Number of upcoming queue items to show (1–10). |
| `use_artwork_colors` | `true` | Tint the background gradient from the current artwork. |
| `browse_label` | `Browse` | Text on the Browse button. |
| `browse_action` | `more-info` | Standard Home Assistant action run by the Browse button. With no action configured it opens the selected player's more-info dialog. Supports `more-info`, `toggle`, `navigate`, `url`, `perform-action`, and `none`. Set `confirmation: true` or `{text: "..."}` to ask first. |

### YAML example

```yaml
type: custom:music-assistant-card
height: 480
default_player: media_player.living_room
players:
  - entity: media_player.living_room
    name: Living Room
  - entity: media_player.kitchen
show_volume: true
volume_step: 5
show_up_next: true
up_next_count: 4
use_artwork_colors: true
browse_label: Open Music
browse_action:
  action: navigate
  navigation_path: /music-assistant
```

Another Browse action example (call a script or service):

```yaml
browse_label: Music Library
browse_action:
  action: perform-action
  perform_action: script.open_music_library
  target: {}
```

## Notes

- Queue data refreshes when the selected player, track or state changes, after controls are used, and every 12 seconds while the card is connected. Progress updates locally every 250 ms from Home Assistant's `media_position` and `media_position_updated_at`, falling back to the queue elapsed time if those attributes are absent.
- Up next items can only be jumped to precisely when the `music_assistant.play_queue_item` service is available; otherwise the selected track is played immediately through `media_player.play_media`, which may change the queue depending on the Music Assistant version.
- Album-art colour extraction is done locally in the browser with a canvas. Artwork on another origin must allow CORS for colour sampling; the artwork itself still displays regardless, and the background falls back to the default gradient if colours cannot be read.
- The card never sends data anywhere; it only calls Home Assistant services for the selected players.

Not affiliated with Music Assistant or Home Assistant.

## License

MIT. UI and interaction adapted from the Kiosk Satellite Music Assistant Card, itself adapted from Touch music card (MIT, Copyright (c) 2026 mnrgrrt / Andrew Perkins).
