# Середовище прототипу

Для першої перевірки встановлено Node.js 24.24.0, npm 11.21.3 і залежності з [package.json](package.json). Точні версії залежностей зберігає [package-lock.json](package-lock.json). Ігрових сцен та команди запуску гри поки немає.

## На цьому Mac з Apple Silicon

Із кореня репозиторію підключити локальну версію Node.js для поточного термінала.

```sh
cd engine
export PATH="$PWD/.toolchain/node-v24.24.0-darwin-arm64/bin:$PATH"
node --version
npm --version
npm ls --depth=0
```

Папки `.toolchain/` і `node_modules/` не входять до Git. Системні налаштування оболонки не змінюються.

## На іншому комп’ютері

Відкрити папку `engine/` і підготувати Node.js версії з [.nvmrc](.nvmrc). Якщо вже встановлено nvm, виконати `nvm install` і `nvm use`. У тому самому терміналі відтворити залежності.

```sh
npm ci
npm ls --depth=0
```

## Далі

[Перша збірка](../agents/FIRST_BATTLE.md) має показати [засідку](../content/encounters/street_ambush.json) й дозволити провести Шипа з C6 через J5 на J6. Phaser перевірено як варіант для відображення поля. Бойові правила лишаються окремими модулями TypeScript за [технічним планом](../docs/technical/README.md).
