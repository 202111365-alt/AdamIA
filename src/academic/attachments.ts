export const maxFileBytes = 3 * 1024 * 1024;
export const maxChatFiles = 4;
export const maxChatBytes = 6 * 1024 * 1024;

export const imageTypes = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
} as const;

export const officeTypes = ['docx', 'xlsx', 'pptx'];
export const textTypes = ['txt', 'csv', 'json', 'md', 'js', 'jsx', 'ts', 'tsx', 'py', 'java', 'c', 'cpp', 'h',
  'cs', 'go', 'rs', 'rb', 'php', 'swift', 'kt', 'sql', 'html', 'css', 'xml', 'sh', 'ps1', 'yaml', 'yml'];

export type FileCapabilities = { pdf: boolean; images: boolean; documents?: boolean };
export const fileExtension = (name: string) => name.split('.').pop()?.toLowerCase() || '';
export const validAttachmentName = (name: string) => name.length <= 180 && Boolean(name.trim()) && !/[\u0000-\u001f/\\]/.test(name);
export function acceptedExtensions(capabilities: FileCapabilities) {
  return [
    ...(capabilities.documents ? [...officeTypes, ...textTypes] : []),
    ...(capabilities.pdf ? ['pdf'] : []),
    ...(capabilities.images ? Object.keys(imageTypes) : []),
  ];
}

export function attachmentProblem(files: Pick<File, 'name' | 'size'>[], capabilities: FileCapabilities) {
  if (files.length > maxChatFiles) return `Puedes adjuntar hasta ${maxChatFiles} archivos por mensaje.`;
  const allowed = acceptedExtensions(capabilities);
  for (const { name, size } of files) {
    if (!validAttachmentName(name)) return 'El nombre del adjunto debe tener hasta 180 caracteres y ser válido.';
    if (!allowed.includes(fileExtension(name))) return `El formato de «${name.slice(0, 90)}» no está habilitado.`;
    if (!size || size > maxFileBytes) return `«${name.slice(0, 90)}» debe tener entre 1 byte y 3 MB.`;
  }
  if (files.reduce((sum, file) => sum + file.size, 0) > maxChatBytes) return 'Los archivos pueden sumar hasta 6 MB.';
  return '';
}
