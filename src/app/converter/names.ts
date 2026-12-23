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
