// Produce one self-contained file for demoing practice mode without a web server.
import { build } from 'vite'
import { readFile, writeFile } from 'node:fs/promises'
const data = async (file, type) =>
  'data:' + type + ';base64,' + (await readFile(file)).toString('base64')
const wasm = await data('public/game.wasm', 'application/wasm')
const result = await build({
  plugins: [
    {
      name: 'portable-engine',
      enforce: 'pre',
      transform(code, id) {
        if (id.endsWith('/src/main.tsx'))
          return code
            .replace("'/game.wasm'", JSON.stringify(wasm))
            .replace('"/game.wasm"', JSON.stringify(wasm))
      },
    },
  ],
  build: {
    write: false,
    assetsInlineLimit: Infinity,
    cssCodeSplit: false,
    modulePreload: false,
    rolldownOptions: { output: { codeSplitting: false } },
  },
})
const output = result.output
const js = output.find((x) => x.type === 'chunk' && x.isEntry).code
let css = output.find((x) => x.fileName.endsWith('.css')).source
for (const name of ['heroes', 'rookies', 'skills', 'arena']) {
  css = css.replaceAll('/' + name + '.png', await data('public/' + name + '.png', 'image/png'))
}
const logo = await data('public/bolt.svg', 'image/svg+xml')
const html = (await readFile('index.html', 'utf8'))
  .replace('/bolt.svg', logo)
  .replace('</head>', () => '<style>' + css + '</style></head>')
  .replace(
    /<script.*?<\/script>/,
    () =>
      '<script type="module">' +
      js.replaceAll('/bolt.svg', logo).replace(/<\/script/gi, '<\\/script') +
      '</script>',
  )
await writeFile('dist/Magic-Area.html', html)
