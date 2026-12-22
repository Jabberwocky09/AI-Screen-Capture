# AI Screen Capture

A browser extension that sends a selected area of a webpage to Google Gemini and shows the answer on the same page. It is written in plain JavaScript (Manifest V3), with no build step and no dependencies.

## Features

- Select any visible area of a webpage and get an answer without leaving the tab
- Three presets: Quick, Normal and Detailed
- Custom prompt, model, thinking level, image resolution, output limit and temperature
- Automatic image cropping, resizing and PNG/JPEG selection
- Automatic retry when a request fails for a temporary reason
- Up to two backup API keys
- Token usage counter
- Adjustable panel transparency and an optional hidden selector

## Installation

You need Chrome or another Chromium-based browser, and a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).

1. Download this repository (**Code → Download ZIP**) and extract it, or clone it.
2. Open `chrome://extensions`.
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the folder that contains `manifest.json`.
5. Click the extension icon, paste your key into **API Key 1**, then click **Save settings**.
6. Reload any tabs that were already open.

## Usage

1. Press `C` on a webpage, or click **Start selection** in the popup.
2. Drag over the area you want to ask about.
3. Press `Enter` to send it. The answer appears in the bottom-right corner.

The question sent with each image is the **Prompt** in the settings popup. Edit it to change what Gemini does, for example "Translate this text into Indonesian."

### Shortcuts

| Key       | When                           | Action                    |
| --------- | ------------------------------ | ------------------------- |
| `C`     | On a page, outside text fields | Start selecting           |
| `Enter` | While selecting                | Send the selected area    |
| `Esc`   | While selecting                | Cancel                    |
| `T`     | While selecting                | Show or hide the selector |
| `M`     | Answer panel open              | Hide the panel            |
| `O`     | Answer panel hidden            | Show the panel again      |
| `E`     | Answer panel open              | Close the panel           |

The extension also suggests `Ctrl+Shift+A` (`Command+Shift+A` on Mac) to start selecting. The browser may leave it unassigned if the combination is already in use. You can set your own at `chrome://extensions/shortcuts`.

## Settings

<img src="docs/popup.png" alt="Settings popup" width="300">

### Modes

Choosing a mode fills in the values below. You can change each one afterwards, then click **Save settings**.

| Mode     | Thinking | Image resolution | Max output tokens | Max image dimension |
| -------- | -------- | ---------------- | ----------------- | ------------------- |
| Quick    | Minimal  | Low              | 700               | 1400 px             |
| Normal   | Low      | Medium           | 1100              | 1800 px             |
| Detailed | Medium   | High             | 1800              | 2400 px             |

On a fresh install, Quick is selected but the max dimension is 1800 px until you choose a mode yourself.

### Options

| Setting                  | Default              | Notes                                                                                                       |
| ------------------------ | -------------------- | ----------------------------------------------------------------------------------------------------------- |
| Model                    | `gemini-3.6-flash` | Any Gemini model code that accepts images                                                                   |
| Thinking                 | Minimal              | Sent only to Gemini 3 models                                                                                |
| Media resolution         | Low                  | Higher helps with small text but uses more tokens. For models older than Gemini 3, choose **Default** |
| Max output tokens        | 700                  | 32 to 8192, including thinking tokens                                                                       |
| Temperature              | 1.0                  | 0 to 2                                                                                                      |
| Image optimization       | Smart                | Smart keeps small or text-heavy captures as PNG and uses JPEG for the rest                                  |
| Max dimension            | 1800 px              | 600 to 4000                                                                                                 |
| JPEG quality             | 0.88                 | 0.5 to 1                                                                                                    |
| Retries                  | 3                    | 1 to 5                                                                                                      |
| UI transparency          | 82%                  | Affects the popup and answer panel. Lower is more transparent                                               |
| Start selector invisible | Off                  | Starts without the overlay and rectangle. The cursor stays a crosshair                                      |

### Backup API keys

API Keys 2 and 3 are optional. Every request starts with API Key 1. The next key is used only when Gemini reports a quota or rate limit, and the panel tells you when this happens.

Gemini applies [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits) per project, not per key, so keys from the same project share one limit. Make sure your use of several keys follows Google's terms.

### Errors and retries

| Response                                 | What happens                     |
| ---------------------------------------- | -------------------------------- |
| Network failure, 408, 500, 502, 503, 504 | Retries with an increasing delay |
| 429, or 403 caused by a quota            | Switches to the next API key     |
| Any other error                          | Shows the error message          |

## Privacy

- The selected area and your prompt are sent directly to the Gemini API. There is no other server.
- API keys, settings and usage totals are stored unencrypted in the browser's local extension storage.
- On the free tier, Google may use submitted content to improve its products, and human reviewers may read it. Avoid capturing passwords or private data. See the [Gemini API terms](https://ai.google.dev/gemini-api/terms).

### Permissions

| Permission                   | Why it is needed                                         |
| ---------------------------- | -------------------------------------------------------- |
| Access to all sites          | Run the selector and capture the visible tab on any page |
| `activeTab`, `scripting` | Crop and resize the capture inside the page              |
| `storage`                  | Save settings and usage totals                           |

## Known limitations

- It does not work on browser pages such as `chrome://` or on the Chrome Web Store.
- Only the visible part of a page can be captured.
- The answer panel can appear in the capture if you select the bottom-right corner of the page.
- Setting **Retries** to 0 saves it as 3.
- `C` does not work while the focus is inside an embedded frame. Click the main page first.
