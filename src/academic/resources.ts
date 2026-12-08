export const resourceTypes = ['PDF', 'Word', 'PowerPoint', 'Excel', 'Video', 'Enlace'] as const;
export type ResourceType = typeof resourceTypes[number];

export const resourceFileLimit = 50 * 1024 * 1024;

export const resourceFileFormats = {
  PDF: { pdf: 'application/pdf' },
  Word: { doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' },
  PowerPoint: { ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  Excel: { xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' },
  Video: { mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' },
} satisfies Record<Exclude<ResourceType, 'Enlace'>, Record<string, string>>;

export function resourceUrl(value?: string) {
  try {
    const url = new URL(value?.trim() || '');
    if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) return url.href;
  } catch {
    // A resource URL must be absolute.
  }
}

export function resourceFileFormat(type: ResourceType, name: string) {
  const extension = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase();
  if (!extension || type === 'Enlace') return;
  const formats: Record<string, string> = resourceFileFormats[type];
  if (Object.hasOwn(formats, extension)) return { extension, contentType: formats[extension] };
}

export function resourceFileError(type: ResourceType, file: Pick<File, 'name' | 'size'>) {
  if (!resourceFileFormat(type, file.name)) return `Elige un archivo de tipo ${type}.`;
  if (file.name.length > 255) return 'Elige un archivo con un nombre de hasta 255 caracteres.';
  if (!file.size) return 'El archivo está vacío.';
  if (file.size > resourceFileLimit) return 'El archivo supera el límite de 50 MB. Puedes agregar su enlace.';
  return '';
}
