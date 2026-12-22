export class ContentError extends Error {
  constructor(
    readonly file: string,
    readonly path: string,
    readonly code: string,
    detail: string,
  ) {
    super(`content/${file} · ${path} — ${detail}`)
    this.name = 'ContentError'
  }
}
