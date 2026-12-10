import { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';

interface BookCoverProps {
  src: string | null;
  title: string;
  author?: string | null;
  dp: string;
  size?: 'sm' | 'md' | 'lg';
}

export function BookCover({ src, title, author, dp, size = 'md' }: BookCoverProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const sizeClasses =
    size === 'lg'
      ? 'w-full aspect-[2/3] max-w-[230px]'
      : size === 'sm'
        ? 'w-14 h-20 shrink-0'
        : 'w-20 h-28 shrink-0';

  if (src && !failed) {
    return (
      <div
        className={`${sizeClasses} overflow-hidden border border-[#E5E5E0] bg-[#F7F7F5] relative`}
      >
        <img
          src={src}
          alt={`Capa do livro ${title}`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`${sizeClasses} border border-[#E5E5E0] bg-[#F7F7F5] flex flex-col justify-between p-3 relative overflow-hidden`}
      aria-label={`Capa indisponível para ${title}`}
    >
      <div className="absolute inset-y-0 left-2 w-px bg-[#E5E5E0]" aria-hidden="true" />
      <div className="pl-2 flex items-center justify-between text-[#5C5C57]">
        <BookOpen className="w-3.5 h-3.5 stroke-[1.5]" aria-hidden="true" />
        {size === 'lg' && (
          <span className="font-mono text-[10px] tracking-tight tabular-nums">{dp}</span>
        )}
      </div>

      <div className="pl-2 my-auto">
        <p
          className={`font-editorial text-[#141413] leading-snug line-clamp-3 ${
            size === 'lg' ? 'text-base' : 'text-[11px]'
          }`}
        >
          {title}
        </p>
        {size === 'lg' && author && (
          <p className="mt-2 text-xs text-[#5C5C57] line-clamp-2">{author}</p>
        )}
      </div>

      {size === 'lg' && (
        <div className="pl-2 pt-2 border-t border-[#E5E5E0] text-[10px] text-[#5C5C57]">
          Sem imagem de capa
        </div>
      )}
    </div>
  );
}
