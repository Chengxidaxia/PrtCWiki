import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { renderInlineMarkdown, renderMarkdown, splitAtFirstSection } from '../lib/markdown.js';
import { isTalkPage } from '../lib/utils.js';
import { ChevronIcon, TalkIcon } from './Icons.jsx';

function resolveImageSrc(image) {
  if (!image) return '';
  if (/^(https?:)?\//.test(image)) return image;
  return `/images/${image.replace(/^images\//, '')}`;
}

export function Infobox({ infobox, page, pages }) {
  if (!infobox) return null;
  const rows = Array.isArray(infobox.rows) ? infobox.rows : [];
  return (
    <aside className="infobox" aria-label={`${infobox.title || page.title} 信息框`}>
      <div className="infobox-title">{infobox.title || page.title}</div>
      {infobox.subtitle ? <div className="infobox-subtitle">{infobox.subtitle}</div> : null}
      {infobox.image ? (
        <div className="infobox-image">
          <img src={resolveImageSrc(infobox.image)} alt={infobox.caption || infobox.title || page.title} loading="lazy" />
        </div>
      ) : null}
      {infobox.caption ? <div className="infobox-caption">{infobox.caption}</div> : null}
      {rows.length ? (
        <table className="infobox-table">
          <tbody>
            {rows.map((row, index) => {
              const [label, value] = Array.isArray(row) ? row : [row?.label, row?.value];
              return (
                <tr key={`${label}-${index}`}>
                  <th scope="row">{label}</th>
                  <td dangerouslySetInnerHTML={{ __html: renderInlineMarkdown(value, { pages }) }} />
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
    </aside>
  );
}

export function TableOfContents({ headings }) {
  const [collapsed, setCollapsed] = useState(false);
  const items = useMemo(() => {
    let top = 0;
    let sub = 0;
    return headings.map((heading) => {
      if (heading.level === 2) {
        top += 1;
        sub = 0;
        return { ...heading, number: String(top) };
      }
      sub += 1;
      return { ...heading, number: `${top}.${sub}` };
    });
  }, [headings]);

  return (
    <nav id="toc" className="toc" aria-label="目录">
      <div className="toctitle">
        <h2>目录</h2>
        <span className="toctoggle">
          [
          <button type="button" className="toctoggle-button" onClick={() => setCollapsed((value) => !value)}>
            {collapsed ? '显示' : '隐藏'}
          </button>
          ]
        </span>
      </div>
      {!collapsed ? (
        <ul className="toc-list">
          {items.map((item) => (
            <li key={item.id} className={`toclevel-${item.level - 1}`}>
              <a href={`#${item.id}`}>
                <span className="tocnumber">{item.number}</span>
                <span className="toctext">{item.text}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </nav>
  );
}

export function CategoryLinks({ page }) {
  const categories = page?.categories || [];
  if (isTalkPage(page) || !categories.length) return null;
  return (
    <div id="catlinks" className="catlinks">
      <span className="catlinks-label">分类</span>
      <span className="catlinks-sep">：</span>
      {categories.map((category, index) => (
        <span key={category}>
          <Link to={`/category/${encodeURIComponent(category)}`}>{category}</Link>
          {index < categories.length - 1 ? <span className="catlinks-sep"> | </span> : null}
        </span>
      ))}
    </div>
  );
}

export function TalkBanner({ page, talkPage, pages }) {
  if (!isTalkPage(page)) return null;
  const subjectSlug = page.subjectSlug || page.slug.replace(/^Talk_/, '');
  const subjectPage = pages.find((item) => item.slug === subjectSlug);
  const title = page.title.replace(/^讨论:/, '');
  return (
    <div className="talk-banner">
      <TalkIcon size={18} />
      <div>
        本页是讨论页，用于讨论条目{' '}
        {subjectPage ? (
          <Link to={`/wiki/${encodeURIComponent(subjectPage.slug)}`}>{subjectPage.title}</Link>
        ) : (
          <span>“{title}”</span>
        )}{' '}
        的内容。请在下方使用二级标题添加新话题，并署名与注明时间。
      </div>
    </div>
  );
}

export function ArticleBody({ page, markdown, pages, showInfobox = true, onClickCapture }) {
  const { html, headings } = useMemo(() => renderMarkdown(markdown, { pages }), [markdown, pages]);
  const { lead, rest } = useMemo(() => splitAtFirstSection(html), [html]);
  const showToc = headings.length >= 3;

  const handleClick = (event) => {
    if (onClickCapture) onClickCapture(event);
    const anchor = event.target.closest ? event.target.closest('a') : null;
    if (!anchor) return;
    const href = anchor.getAttribute('href') || '';
    if (href.startsWith('#') && !href.startsWith('#/')) {
      event.preventDefault();
      const id = href.slice(1);
      if (!id) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const target = document.getElementById(id);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="mw-body-content" onClick={handleClick}>
      <div className="mw-parser-output">
        {showInfobox && page?.infobox ? <Infobox infobox={page.infobox} page={page} pages={pages} /> : null}
        {lead ? <div className="article-lead" dangerouslySetInnerHTML={{ __html: lead }} /> : null}
        {showToc ? <TableOfContents headings={headings} /> : null}
        {rest ? <div className="article-rest" dangerouslySetInnerHTML={{ __html: rest }} /> : null}
      </div>
      <CategoryLinks page={page} />
    </div>
  );
}

export function CollapsibleBox({ title, children, defaultOpen = true, className = '' }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`wiki-box ${className}`}>
      <button type="button" className="wiki-box-head" onClick={() => setOpen((value) => !value)} aria-expanded={open}>
        <span>{title}</span>
        <ChevronIcon size={16} className={open ? 'chevron-open' : ''} />
      </button>
      {open ? <div className="wiki-box-body">{children}</div> : null}
    </div>
  );
}
