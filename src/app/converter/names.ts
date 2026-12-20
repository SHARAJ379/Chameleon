/** The input's name with a new extension, numbered if that name is taken. */
export function outputName(
  inputName: string,
  extension: string,
  taken: ReadonlySet<string>,
): string {
  const base = inputName.replace(/\.[^./\\]*$/, '').replaceAll(/[/\\]/g, '_') || 'picture';
  let name = `${base}.${extension}`;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} (${String(n)}).${extension}`;
  return name;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${String(bytes)} B`;
  if (bytes < 999_500) return `${String(Math.round(bytes / 1000))} KB`;
  return `${(bytes / 1e6).toFixed(1)} MB`;
}
