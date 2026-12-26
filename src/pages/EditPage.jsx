import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArticleBody } from '../components/ArticleView.jsx';
import { AuthPanel } from '../components/AuthPanel.jsx';
import { LoadingPanel, MessageBox } from '../components/MessageBox.jsx';
import { useWiki } from '../context/WikiContext.jsx';
import { describeApiError } from '../lib/github.js';
import { isValidSlug, parseCategories, safeDecode, slugifyTitle } from '../lib/utils.js';

function ToolbarButton({ label, title, onClick }) {
  return (
    <button type="button" className="edit-tool" title={title} onMouseDown={(event) => event.preventDefault()} onClick={onClick}>
      {label}
    </button>
  );
}

export default function EditPage({ mode = 'edit' }) {
  const params = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const {
    pages,
    findPageBySlug,
    loadPageContent,
    saveArticle,
    signedIn,
    user,
    signOut,
  } = useWiki();

  const decodedSlug = mode === 'edit' ? safeDecode(params.slug || '') : '';
  const page = mode === 'edit' ? findPageBySlug(decodedSlug) : null;
  const paramTitle = mode === 'new' ? searchParams.get('title') || '' : '';
  const paramSlug = mode === 'new' ? searchParams.get('slug') || '' : '';
  const initialSlug = mode === 'new' ? paramSlug || slugifyTitle(paramTitle) : '';

  const [title, setTitle] = useState(paramTitle);
  const [slug, setSlug] = useState(initialSlug);
  const [slugTouched, setSlugTouched] = useState(Boolean(paramSlug));
  const [summary, setSummary] = useState('');
  const [categoriesText, setCategoriesText] = useState('');
  const [content, setContent] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [preview, setPreview] = useState(false);
  const [loading, setLoading] = useState(mode === 'edit');
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);
  const textareaRef = useRef(null);

  useEffect(() => {
    if (mode !== 'edit') return undefined;
    if (!page) {
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    loadPageContent(page)
      .then((markdown) => {
        if (cancelled) return;
        setTitle(page.title);
        setSlug(page.slug);
        setSummary(page.summary || '');
        setCategoriesText((page.categories || []).join(', '));
        setContent(markdown);
        setEditSummary('');
        setPreview(false);
        setSaveError('');
        setLoading(false);
      })
      .catch((error) => {
        if (cancelled) return;
        setLoadError(describeApiError(error));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // 仅在条目 slug 改变时重新载入，避免令牌刷新覆盖正在编辑的内容
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, page?.slug]);

  useEffect(() => {
    if (mode !== 'new') return;
    setTitle(paramTitle);
    setSlug(initialSlug);
    setSlugTouched(Boolean(paramSlug));
    setSummary('');
    setCategoriesText('');
    setContent('');
    setEditSummary('');
    setPreview(false);
    setSaveError('');
    setLoadError('');
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, paramTitle, paramSlug]);

  const previewPage = useMemo(
    () => ({
      ...(page || {}),
      title: title.trim() || '新条目',
      slug: mode === 'new' ? slug : page?.slug || slug,
      categories: parseCategories(categoriesText),
    }),
    [page, title, slug, mode, categoriesText],
  );

  const handleTitleChange = (value) => {
    setTitle(value);
    if (mode === 'new' && !slugTouched) {
      setSlug(slugifyTitle(value));
    }
  };

  const wrapSelection = (before, after = before, placeholder = '文字') => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? content.length;
    const end = el?.selectionEnd ?? content.length;
    const selected = content.slice(start, end) || placeholder;
    const next = content.slice(0, start) + before + selected + after + content.slice(end);
    setContent(next);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const cursor = start + before.length;
      el.setSelectionRange(cursor, cursor + selected.length);
    });
  };

  const prefixLine = (prefix, placeholder = '文字') => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? content.length;
    const end = el?.selectionEnd ?? content.length;
    const lineStart = content.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const nextBreak = content.indexOf('\n', end);
    const lineEnd = nextBreak === -1 ? content.length : nextBreak;
    const segment = content.slice(lineStart, lineEnd) || placeholder;
    const next = content.slice(0, lineStart) + prefix + segment + content.slice(lineEnd);
    setContent(next);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const cursor = lineStart + prefix.length;
      el.setSelectionRange(cursor, cursor + segment.length);
    });
  };

  const handleSave = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaveError('');
    const trimmedTitle = title.trim();
    const nextSlug = mode === 'new' ? slug.trim() : page?.slug;

    if (!trimmedTitle) {
      setSaveError('请填写条目标题。');
      return;
    }
    if (mode === 'new') {
      if (!nextSlug || !isValidSlug(nextSlug)) {
        setSaveError('页面标识（slug）不能为空，且不能包含 / \\ : * ? " < > | # % { } [ ] 等字符。');
        return;
      }
    }
    if (!content.trim()) {
      setSaveError('条目正文不能为空。');
      return;
    }

    setSaving(true);
    try {
      const result = await saveArticle({
        mode,
        slug: nextSlug,
        title: trimmedTitle,
        summary,
        categories: parseCategories(categoriesText),
        content,
        editSummary,
      });
      navigate(`/wiki/${encodeURIComponent(result.page.slug)}`, {
        state: {
          saved: true,
          commitSha: result.commit?.sha || '',
          savedTitle: result.page.title,
        },
      });
    } catch (error) {
      setSaveError(describeApiError(error));
      setSaving(false);
    }
  };

  const cancelTo = mode === 'edit' && page ? `/wiki/${encodeURIComponent(page.slug)}` : '/';
  const headingText = mode === 'new' ? `创建：${title.trim() || '新条目'}` : `编辑：${page?.title || decodedSlug}`;

  if (mode === 'edit' && !page) {
    const fallbackTitle = decodedSlug.replace(/_/g, ' ');
    const createHref = `/new?title=${encodeURIComponent(fallbackTitle)}&slug=${encodeURIComponent(decodedSlug)}`;
    return (
      <article className="mw-body edit-page">
        <h1 className="firstHeading">
          <span className="mw-page-title-main">编辑：{fallbackTitle}</span>
        </h1>
        <div className="siteSub">来自 PrtCWiki</div>
        <MessageBox type="notice" title="条目不存在">
          无法编辑不存在的条目“{fallbackTitle}”。您可以先创建它。
        </MessageBox>
        <div className="missing-actions">
          <Link className="mw-button mw-button-primary" to={createHref}>
            创建此页面
          </Link>
          <Link className="mw-button mw-button-quiet" to="/special/all-pages">
            浏览所有页面
          </Link>
        </div>
      </article>
    );
  }

  return (
    <article className="mw-body edit-page">
      <h1 className="firstHeading">
        <span className="mw-page-title-main">{headingText}</span>
      </h1>
      <div className="siteSub">来自 PrtCWiki</div>

      {mode === 'edit' && loading ? <LoadingPanel label="正在读取条目源代码…" /> : null}

      {mode === 'edit' && !loading && loadError ? (
        <MessageBox type="error" title="无法加载条目">
          {loadError}
        </MessageBox>
      ) : null}

      {!signedIn ? (
        <>
          {mode === 'edit' && loading ? null : (
            <>
              <MessageBox type="notice">
                您正在编辑{page ? <>条目“{page.title}”</> : '新条目'}。登录后即可保存修改；未登录前仍可先阅读说明。
              </MessageBox>
              <AuthPanel />
            </>
          )}
        </>
      ) : null}

      {signedIn && (mode === 'new' || (!loading && !loadError)) ? (
        <form className="edit-form" onSubmit={handleSave}>
          <div className="edit-auth-strip">
            <span>
              已登录为 <strong>{user?.name || user?.login}</strong>
              {user?.name && user?.login && user.name !== user.login ? ` (@${user.login})` : ''}，保存后由后端以该 GitHub
              身份提交到数据仓库。
            </span>
            <button type="button" className="mw-button mw-button-quiet mw-button-small" onClick={signOut}>
              退出登录
            </button>
          </div>

          {saveError ? (
            <MessageBox type="error" title="保存失败">
              {saveError}
            </MessageBox>
          ) : null}

          {mode === 'new' ? (
            <div className="edit-meta-grid">
              <label className="edit-field">
                <span className="edit-label">条目标题</span>
                <input
                  className="mw-input"
                  type="text"
                  value={title}
                  onChange={(event) => handleTitleChange(event.target.value)}
                  placeholder="例如：示例条目"
                  disabled={saving}
                  autoFocus={!paramTitle}
                />
              </label>
              <label className="edit-field">
                <span className="edit-label">页面标识（slug）</span>
                <input
                  className="mw-input"
                  type="text"
                  value={slug}
                  onChange={(event) => {
                    setSlugTouched(true);
                    setSlug(event.target.value);
                  }}
                  placeholder="例如：Example_Page"
                  disabled={saving}
                />
                <span className="edit-hint">对应仓库中的 data/pages/{slug || 'Example_Page'}.md，建议使用字母、数字与下划线。</span>
              </label>
            </div>
          ) : null}

          <div className="edit-meta-grid">
            <label className="edit-field">
              <span className="edit-label">摘要</span>
              <input
                className="mw-input"
                type="text"
                value={summary}
                onChange={(event) => setSummary(event.target.value)}
                placeholder="用一两句话概括条目内容，显示在首页、列表与搜索结果中"
                disabled={saving}
              />
            </label>
            <label className="edit-field">
              <span className="edit-label">分类</span>
              <input
                className="mw-input"
                type="text"
                value={categoriesText}
                onChange={(event) => setCategoriesText(event.target.value)}
                placeholder="多个分类用逗号分隔，例如：互联网, 软件"
                disabled={saving}
              />
            </label>
          </div>

          <div className="edit-toolbar" role="toolbar" aria-label="编辑工具栏">
            <ToolbarButton label="B" title="粗体" onClick={() => wrapSelection('**', '**', '粗体文字')} />
            <ToolbarButton label="I" title="斜体" onClick={() => wrapSelection('*', '*', '斜体文字')} />
            <ToolbarButton label="H2" title="二级标题" onClick={() => prefixLine('## ', '标题')} />
            <ToolbarButton label="[[链接]]" title="内部链接" onClick={() => wrapSelection('[[', ']]', '条目名称')} />
            <ToolbarButton label="外部链接" title="外部链接" onClick={() => wrapSelection('[', '](https://)', '链接文字')} />
            <ToolbarButton label="列表" title="无序列表" onClick={() => prefixLine('- ', '列表项')} />
            <ToolbarButton label="代码" title="行内代码" onClick={() => wrapSelection('`', '`', 'code')} />
            <span className="edit-toolbar-spacer" />
            <button
              type="button"
              className="mw-button mw-button-small"
              onClick={() => setPreview((value) => !value)}
              disabled={saving}
            >
              {preview ? '隐藏预览' : '显示预览'}
            </button>
          </div>

          {preview ? (
            <section className="edit-preview" aria-label="预览">
              <div className="edit-preview-banner">预览（尚未保存）</div>
              {content.trim() ? (
                <ArticleBody page={previewPage} markdown={content} pages={pages} showInfobox={mode === 'edit'} />
              ) : (
                <p className="edit-preview-empty">暂无可预览的内容。</p>
              )}
            </section>
          ) : null}

          <label className="edit-field edit-content-field">
            <span className="edit-label">条目正文（Markdown，支持 [[内部链接]]）</span>
            <textarea
              ref={textareaRef}
              className="edit-textarea"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="在这里撰写条目正文。使用 ## 创建章节，使用 [[条目名称]] 链接到其他条目。"
              rows={24}
              spellCheck="false"
              disabled={saving}
            />
            <span className="edit-hint edit-char-count">当前 {content.length} 个字符 · 语法说明见 Wiki语法</span>
          </label>

          <label className="edit-field edit-summary-field">
            <span className="edit-label">编辑摘要（写入 GitHub 提交说明）</span>
            <input
              className="mw-input"
              type="text"
              value={editSummary}
              onChange={(event) => setEditSummary(event.target.value)}
              placeholder={mode === 'new' ? `留空则使用：创建 ${title.trim() || '新条目'}` : `留空则使用：编辑 ${page?.title || ''}`}
              disabled={saving}
            />
          </label>

          <div className="edit-actions">
            <button type="submit" className="mw-button mw-button-primary" disabled={saving}>
              {saving ? '正在提交到 GitHub…' : '保存页面'}
            </button>
            <Link className="mw-button mw-button-quiet" to={cancelTo} aria-disabled={saving}>
              取消
            </Link>
            <span className="edit-actions-note">
              保存会在一次提交中同时更新 <code>data/pages/{mode === 'new' ? `${slug || 'Example_Page'}.md` : page?.file}</code> 与 <code>data/pages.json</code>。
            </span>
          </div>
        </form>
      ) : null}
    </article>
  );
}
