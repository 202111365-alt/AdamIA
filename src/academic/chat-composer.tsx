import { useRef, type FormEvent } from 'react';
import { FileText, Plus, Send, X } from 'lucide-react';
import { acceptedExtensions, fileExtension, type FileCapabilities } from './attachments';

type Props = {
  files: File[];
  value: string;
  onChange: (value: string) => void;
  onAdd: (files: File[]) => void;
  onRemove: (index: number) => void;
  onSubmit: (event: FormEvent) => void;
  capabilities: FileCapabilities | null;
  online: boolean;
  canRespond: boolean;
  busy: boolean;
};

function sizeLabel(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toLocaleString('es-PE', { maximumFractionDigits: 1 })} MB`;
}

export function ChatComposer({ files, value, onChange, onAdd, onRemove, onSubmit, capabilities, online, canRespond, busy }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const extensions = capabilities ? acceptedExtensions(capabilities) : [];
  const canSend = !busy && (Boolean(value.trim()) || files.length > 0) && (online || !files.length);
  return <form onSubmit={onSubmit} className="chat-box">
    {files.length > 0 && <ul className="chat-files" aria-label="Archivos adjuntos">
      {files.map((file, index) => <li key={`${file.name}:${file.size}:${file.lastModified}`}>
        <FileText size={19} aria-hidden="true"/>
        <span><strong title={file.name}>{file.name}</strong><small>{fileExtension(file.name).toUpperCase()} · {sizeLabel(file.size)}</small></span>
        <button type="button" className="icon-button" aria-label={`Quitar ${file.name}`} disabled={busy} onClick={() => onRemove(index)}><X size={15}/></button>
      </li>)}
    </ul>}
    <label className="sr-only" htmlFor="assistant-question">Tu pregunta</label>
    <textarea id="assistant-question" rows={2} value={value} maxLength={files.length ? 11100 : 12000}
      placeholder={files.length ? 'Añade un comentario o una pregunta…' : 'Escribe tu pregunta…'}
      onChange={event => onChange(event.target.value)}
      onKeyDown={event => {
        if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing ||
          !window.matchMedia('(pointer: fine)').matches) return;
        event.preventDefault();
        if (canSend) event.currentTarget.form?.requestSubmit();
      }}/>
    <div className="chat-box-actions">
      {extensions.length > 0 && online && <>
        <input ref={picker} type="file" hidden multiple accept={extensions.map(format => `.${format}`).join(',')}
          aria-label="Seleccionar archivos" onChange={event => {
            onAdd(Array.from(event.currentTarget.files || []));
            event.currentTarget.value = '';
          }}/>
        <button type="button" className="icon-button chat-add-files" aria-label="Adjuntar archivos" title="Adjuntar archivos" disabled={busy}
          onClick={() => picker.current?.click()}><Plus size={21}/></button>
      </>}
      <button type="submit" className="button send-button" aria-label={canRespond ? 'Enviar consulta' : 'Guardar consulta'} disabled={!canSend}><Send size={19}/></button>
    </div>
  </form>;
}
