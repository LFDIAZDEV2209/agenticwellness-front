'use client';

import { Globe } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useI18n } from '@/providers/i18n-provider';

export function LanguageToggle({ className, includeLocaleInName = false }: {
  className?: string;
  includeLocaleInName?: boolean;
}) {
  const { lang, toggleLang, t } = useI18n();
  const locale = lang.toUpperCase();
  const action = t('Cambiar idioma a {target}', { target: lang === 'es' ? 'English' : 'Español' });

  return (
    <button
      type="button"
      onClick={toggleLang}
      aria-label={includeLocaleInName ? `${locale}. ${action}` : action}
      className={cn(
        "flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-accent transition-colors",
        className,
      )}
      title={t(lang === 'es' ? 'Cambiar a English' : 'Cambiar a Español')}
    >
      <Globe className="h-4 w-4" />
      <span className="hidden sm:inline">{locale}</span>
    </button>
  );
}
