import { readFileSync, existsSync, appendFileSync, writeFileSync } from 'node:fs'
const deps = Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).dependencies)
const notices = [...deps, 'scheduler']
  .map((name) => {
    const root = `node_modules/${name}/`
    const file = ['LICENSE', 'LICENSE.md', 'license'].find((file) => existsSync(root + file))
    const pkg = JSON.parse(readFileSync(root + 'package.json', 'utf8'))
    return `==== ${name} ${pkg.version} ====\n${readFileSync(root + file, 'utf8')}`
  })
  .join('\n\n')
writeFileSync('THIRD_PARTY_NOTICES.txt', notices)
appendFileSync('dist/index.html', `\n<!--\n${notices.replaceAll('--', '- -')}\n-->\n`)
