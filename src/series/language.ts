// Shared by the static page builder and the interactive chart.
export function translator(language: string) {
  return (en: string, ru: string, zh: string) => {
    if (language === 'zh-CN') return zh;
    return language === 'ru' ? ru : en;
  };
}
