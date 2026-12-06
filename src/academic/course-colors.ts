const colors: Record<string, string> = {
  'arquitectura y evolución de software': '#008579',
  'diseño de software': '#7E57C2',
  'fundamentos de la nube': '#2877C7',
  'gestión de proyectos': '#BC5C12',
  'matemática discreta': '#C33F6D',
};

export function courseColor(name: string) {
  return colors[name.trim().toLocaleLowerCase('es')];
}
