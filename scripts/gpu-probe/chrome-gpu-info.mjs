// Print the text of chrome://gpu, Chrome's report on its own graphics, from
// headless Chrome for Testing launched as chrome.mjs --plain launches it:
// Puppeteer's defaults plus only the Chrome switches given here.
//
//   node scripts/gpu-probe/chrome-gpu-info.mjs [--some-chrome-switch]...
//
// The report gives the command line Chrome ended up with, the status of each
// feature ("WebGPU: Disabled"), the problems that turned features off, and,
// under "Dawn Info", every adapter WebGPU could use, each with a
// "[WebGPU Status]" saying whether Chrome allows it. Headless Chrome adds
// --disable-gpu to its own command line unless it is given --enable-gpu, so
// pass that switch to see the GPU process at all.
//
// Exit status: 0 if the report was printed; 1 if it never filled in.
import puppeteer from 'puppeteer';

const flags = process.argv.slice(2);
const browser = await puppeteer.launch({ headless: true, args: flags });
const page = await browser.newPage();
await page.goto('chrome://gpu');

// chrome://gpu draws into shadow roots and fills in sections as the GPU
// process reports, so read its text once a second until it stops changing.
const read = () =>
  page.evaluate(() => {
    const out = [];
    const walk = (node) => {
      if (node.shadowRoot) walk(node.shadowRoot);
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          const text = child.textContent.trim();
          if (text) out.push(text);
        } else if (child.nodeType === Node.ELEMENT_NODE && !['STYLE', 'SCRIPT'].includes(child.tagName)) {
          walk(child);
        }
      }
    };
    walk(document.body);
    return out.join('\n');
  });
let text = '';
for (let waited = 0; waited < 15000; waited += 1000) {
  await new Promise((r) => setTimeout(r, 1000));
  const next = await read();
  if (next === text && next.includes('Dawn Info')) break;
  text = next;
}

console.log(text);
await browser.close();
process.exit(text.includes('Graphics Feature Status') ? 0 : 1);
