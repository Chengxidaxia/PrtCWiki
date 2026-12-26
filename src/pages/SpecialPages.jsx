import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { LoadingPanel, MessageBox } from '../components/MessageBox.jsx';
import { useWiki } from '../context/WikiContext.jsx';
import { describeApiError, fetchRecentChanges, searchPages } from '../lib/github.js';
import {
  findSearchSnippet,
  formatDate,
  formatShortDate,
  isTalkPage,
  safeDecode,
} from '../lib/utils.js';

function PageList({ items }) {
  return (
    <ul className="allpages-list">
      {items.map((page) => (
        <li key={page.slug}>
          <div className="allpages-line">
            <Link to={`/wiki/${encodeURIComponent(page.slug)}`} className="allpages-title">
              {page.title}
            </Link>
            <span className="allpages-date">
              最后修订：{formatDate(page.updatedAt, { time: false, weekday: false })}
            </span>
          </div>
          {page.summary ? <div className="allpages-summary">{page.summary}</div> : null}
        </li>
      ))}
    </ul>
  );
}

export function AllPages() {
  const { articles, talkPages, categories, categoryMap } = useWiki();
  const uncategorized = articles.filter((page) => !(page.categories || []).length);

  return (
    <article className="mw-body special-page">
      <h1 className="firstHeading">
        <span className="mw-page-title-main">所有页面</span>
      </h1>
      <div className="siteSub">来自 PrtCWiki</div>
      <p className="page-intro">
        本页列出 PrtCWiki 的全部内容页面与讨论页，目前共有 <strong>{articles.length}</strong> 篇条目、
        <strong>{talkPages.length}</strong> 个讨论页，涵盖 <strong>{categories.length}</strong> 个分类。
      </p>

      {categories.length ? (
        <div className="allpages-toc">
          {categories.map((category) => (
            <Link key={category} to={`/category/${encodeURIComponent(category)}`} className="category-chip">
              {category}（{categoryMap.get(category)?.length || 0}）
            </Link>
          ))}
        </div>
      ) : null}

      {categories.map((category) => {
        const items = categoryMap.get(category) || [];
        return (
          <section key={category} className="allpages-section">
            <h2>
              {category} <span className="count-badge">{items.length}</span>
            </h2>
            <PageList items={items} />
          </section>
        );
      })}

      {uncategorized.length ? (
        <section className="allpages-section">
          <h2>
            未分类 <span className="count-badge">{uncategorized.length}</span>
          </h2>
          <PageList items={uncategorized} />
        </section>
      ) : null}

      {talkPages.length ? (
        <section className="allpages-section">
          <h2>
            讨论页 <span className="count-badge">{talkPages.length}</span>
          </h2>
          <PageList items={talkPages} />
        </section>
      ) : null}

      {!articles.length && !talkPages.length ? (
        <MessageBox type="notice">仓库中暂时还没有页面。登录后点击“新建条目”创建第一篇条目吧。</MessageBox>
      ) : null}
    </article>
  );
}

export function RecentChanges() {
  const { pages, manifest } = useWiki();
  const [commitState, setCommitState] = useState({ status: 'loading', items: [], error: '' });

  const pageChanges = useMemo(
    () =>
      pages
        .slice()
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()),
    [pages],
  );

  useEffect(() => {
    let cancelled = false;
    setCommitState({ status: 'loading', items: [], error: '' });
    fetchRecentChanges(20)
      .then((data) => {
        if (!cancelled) setCommitState({ status: 'ready', items: data?.items || [], error: '' });
      })
      .catch((error) => {
        if (!cancelled) {
          setCommitState({ status: 'error', items: [], error: describeApiError(error) });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [manifest?.updatedAt]);

  return (
    <article className="mw-body special-page recent-page">
      <h1 className="firstHeading">
        <span className="mw-page-title-main">最近更改</span>
      </h1>
      <div className="siteSub">来自 PrtCWiki</div>
      <p className="page-intro">
        跟踪 PrtCWiki 条目的最新修订。左侧列出页面索引中最近更新的条目，右侧直接读取 GitHub 仓库的提交记录。
        {manifest?.updatedAt ? <> 索引最后更新于 {formatShortDate(manifest.updatedAt)}。</> : null}
      </p>

      <div className="recent-grid">
        <section className="recent-col">
          <h2>最近修订的页面</h2>
          <ul className="recent-list">
            {pageChanges.map((page) => (
              <li key={page.slug}>
                <div className="recent-line">
                  <Link to={`/wiki/${encodeURIComponent(page.slug)}`} className="recent-title">
                    {page.title}
                  </Link>
                  {isTalkPage(page) ? <span className="ns-tag">讨论</span> : null}
                  <span className="recent-time">{formatShortDate(page.updatedAt)}</span>
                </div>
                <div className="recent-summary">{page.summary}</div>
                <div className="recent-links">
                  <Link to={`/history/${encodeURIComponent(page.slug)}`}>查看历史</Link>
                  <span> · </span>
                  <Link to={`/edit/${encodeURIComponent(page.slug)}`}>编辑</Link>
                  {(page.categories || []).map((category) => (
                    <span key={category}>
                      <span> · </span>
                      <Link to={`/category/${encodeURIComponent(category)}`}>{category}</Link>
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="recent-col">
          <h2>GitHub 提交记录</h2>
          {commitState.status === 'loading' ? <LoadingPanel label="正在读取提交记录…" /> : null}
          {commitState.status === 'error' ? (
            <MessageBox type="warning" title="无法读取提交记录">
              {commitState.error}
            </MessageBox>
          ) : null}
          {commitState.status === 'ready' && !commitState.items.length ? (
            <MessageBox type="notice">暂无提交记录。</MessageBox>
          ) : null}
          {commitState.status === 'ready' && commitState.items.length ? (
            <ul className="commit-list">
              {commitState.items.map((commit) => (
                <li key={commit.sha}>
                  <div className="commit-msg">{commit.message.split('\n')[0]}</div>
                  <div className="commit-meta">
                    <strong>{commit.authorName}</strong>
                    <span> · {formatShortDate(commit.date)}</span>
                    <span> · </span>
                    {commit.htmlUrl ? (
                      <a href={commit.htmlUrl} target="_blank" rel="noreferrer" className="external">
                        {commit.sha.slice(0, 7)}
                      </a>
                    ) : (
                      <code>{commit.sha.slice(0, 7)}</code>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      </div>
    </article>
  );
}

function HighlightSnippet({ text, query }) {
  const snippet = findSearchSnippet(text, query);
  return (
    <>
      {snippet.before}
      {snippet.match ? <mark>{snippet.match}</mark> : null}
      {snippet.after}
    </>
  );
}

export function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const q = (searchParams.get('q') || '').trim();
  const [input, setInput] = useState(q);
  const [state, setState] = useState({ status: 'idle', items: [], error: '' });

  useEffect(() => {
    setInput(q);
  }, [q]);

  useEffect(() => {
    if (!q) {
      setState({ status: 'idle', items: [], error: '' });
      return undefined;
    }
    let cancelled = false;
    setState({ status: 'loading', items: [], error: '' });
    searchPages(q)
      .then((data) => {
        if (!cancelled) setState({ status: 'ready', items: data?.items || [], error: '' });
      })
      .catch((error) => {
        if (!cancelled) {
          setState({ status: 'error', items: [], error: describeApiError(error) || '搜索失败' });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [q]);

  const handleSubmit = (event) => {
    event.preventDefault();
    const next = input.trim();
    if (next) setSearchParams({ q: next });
    else setSearchParams({});
  };

  return (
    <article className="mw-body special-page search-page">
      <h1 className="firstHeading">
        <span className="mw-page-title-main">搜索结果</span>
      </h1>
      <div className="siteSub">来自 PrtCWiki</div>

      <form className="search-page-form" onSubmit={handleSubmit} role="search">
        <input
          className="mw-input search-page-input"
          type="search"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="搜索 PrtCWiki 的标题、摘要与正文…"
          aria-label="搜索关键词"
        />
        <button type="submit" className="mw-button mw-button-primary">
          搜索
        </button>
      </form>

      {q ? (
        <p className="search-summary">
          搜索 <strong>“{q}”</strong>
          {state.status === 'ready' ? <> · 共找到 <strong>{state.items.length}</strong> 个结果</> : null}
        </p>
      ) : null}

      {state.status === 'loading' ? (
        <LoadingPanel label={`正在搜索“${q}”…`} />
      ) : null}

      {state.status === 'error' ? (
        <MessageBox type="error" title="搜索失败">
          {state.error}
        </MessageBox>
      ) : null}

      {state.status === 'idle' ? (
        <MessageBox type="notice">
          在左侧搜索框或上方输入关键词，即可搜索全部条目的标题、摘要、分类与正文。多个关键词之间以空格分隔，将同时匹配。
        </MessageBox>
      ) : null}

      {state.status === 'ready' && state.items.length === 0 ? (
        <MessageBox type="notice" title="没有找到结果">
          没有与“{q}”匹配的条目。您可以尝试更简短的关键词，或<Link to="/special/all-pages">浏览所有页面</Link>，也可以<Link to={`/new?title=${encodeURIComponent(q)}`}>创建该条目</Link>。
        </MessageBox>
      ) : null}

      {state.status === 'ready' && state.items.length > 0 ? (
        <ol className="search-results">
          {state.items.map(({ page, plain }) => (
            <li key={page.slug} className="search-result">
              <div className="search-result-title">
                <Link to={`/wiki/${encodeURIComponent(page.slug)}`}>{page.title}</Link>
                {isTalkPage(page) ? <span className="ns-tag">讨论</span> : null}
              </div>
              <p className="search-snippet">
                <HighlightSnippet text={plain || page.summary || ''} query={q} />
              </p>
              <div className="search-meta">
                {(page.categories || []).map((category) => (
                  <Link key={category} className="category-chip category-chip-small" to={`/category/${encodeURIComponent(category)}`}>
                    {category}
                  </Link>
                ))}
                <span>最后修订：{formatDate(page.updatedAt, { time: false, weekday: false })}</span>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
    </article>
  );
}

export function CategoryPage() {
  const { name } = useParams();
  const decoded = safeDecode(name || '');
  const { categories, categoryMap } = useWiki();
  const items = categoryMap.get(decoded) || [];

  return (
    <article className="mw-body special-page">
      <h1 className="firstHeading">
        <span className="mw-page-title-main">分类:{decoded}</span>
      </h1>
      <div className="siteSub">来自 PrtCWiki</div>
      {items.length ? (
        <>
          <p className="page-intro">
            以下共有 <strong>{items.length}</strong> 个页面属于分类“{decoded}”。
          </p>
          <PageList items={items} />
        </>
      ) : (
        <MessageBox type="notice" title="空分类">
          分类“{decoded}”下暂时没有页面。
        </MessageBox>
      )}
      <div className="allpages-toc category-nav">
        <span className="home-category-label">所有分类：</span>
        {categories.map((category) => (
          <Link
            key={category}
            to={`/category/${encodeURIComponent(category)}`}
            className={`category-chip ${category === decoded ? 'category-chip-active' : ''}`}
          >
            {category}
          </Link>
        ))}
      </div>
    </article>
  );
}

export function RandomPage() {
  const { articles } = useWiki();
  const target = useMemo(() => {
    if (!articles.length) return null;
    return articles[Math.floor(Math.random() * articles.length)];
  }, [articles]);

  if (!target) {
    return (
      <article className="mw-body special-page">
        <h1 className="firstHeading">随机条目</h1>
        <div className="siteSub">来自 PrtCWiki</div>
        <MessageBox type="notice">目前还没有可浏览的条目。</MessageBox>
      </article>
    );
  }
  return <Navigate replace to={`/wiki/${encodeURIComponent(target.slug)}`} />;
}

export function NotFoundPage() {
  return (
    <article className="mw-body special-page">
      <h1 className="firstHeading">
        <span className="mw-page-title-main">页面不存在</span>
      </h1>
      <div className="siteSub">来自 PrtCWiki</div>
      <MessageBox type="notice" title="找不到该页面">
        您访问的地址不存在，可能链接有误或页面已被移动。
      </MessageBox>
      <p>
        <Link to="/">返回首页</Link> · <Link to="/special/all-pages">浏览所有页面</Link> ·{' '}
        <Link to="/special/search">搜索条目</Link>
      </p>
    </article>
  );
}
