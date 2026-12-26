import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { REPO_FULL_NAME, REPO_URL } from '../config.js';
import { useWiki } from '../context/WikiContext.jsx';
import { renderMarkdown, splitAtFirstSection } from '../lib/markdown.js';
import { formatDate, formatShortDate, relativeTime } from '../lib/utils.js';
import { GitHubIcon } from '../components/Icons.jsx';

export default function HomePage() {
  const { site, articles, categories, talkPages, pages, manifest, loadPageContent } = useWiki();
  const [featuredState, setFeaturedState] = useState({ status: 'loading', leadHtml: '', error: '' });

  const featured =
    pages.find((page) => page.slug === site?.featured) ||
    articles.find((page) => page.featured) ||
    articles[0] ||
    null;

  const recent = useMemo(
    () =>
      articles
        .slice()
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        .slice(0, 4),
    [articles],
  );

  useEffect(() => {
    if (!featured) {
      setFeaturedState({ status: 'ready', leadHtml: '', error: '' });
      return undefined;
    }
    let cancelled = false;
    setFeaturedState({ status: 'loading', leadHtml: '', error: '' });
    loadPageContent(featured)
      .then((markdown) => {
        if (cancelled) return;
        const { html } = renderMarkdown(markdown, { pages });
        const { lead } = splitAtFirstSection(html);
        setFeaturedState({ status: 'ready', leadHtml: lead, error: '' });
      })
      .catch((error) => {
        if (cancelled) return;
        setFeaturedState({
          status: 'error',
          leadHtml: '',
          error: error?.message || '无法读取特色条目内容',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [featured?.slug, pages, loadPageContent]);

  const siteName = site?.name || 'PrtCWiki';
  const didYouKnow = Array.isArray(site?.didYouKnow) ? site.didYouKnow : [];

  return (
    <article className="mw-body home-page">
      <h1 className="firstHeading">
        <span className="mw-page-title-main">首页</span>
      </h1>
      <div className="siteSub">来自 {siteName}</div>

      <section className="home-welcome">
        <div className="home-welcome-main">
          <div className="home-kicker">欢迎来到</div>
          <h2 className="home-title">{siteName}</h2>
          <p className="home-tagline">{site?.tagline || '自由的维基百科风格知识库'}</p>
          <p className="home-description">{site?.description}</p>
          <div className="home-actions">
            <Link className="mw-button mw-button-primary" to="/special/random">
              随机条目
            </Link>
            <Link className="mw-button" to="/wiki/Editing_Guide">
              参与编辑
            </Link>
            <Link className="mw-button mw-button-quiet" to="/special/all-pages">
              浏览所有页面
            </Link>
          </div>
          <div className="home-stats">
            <div className="home-stat">
              <strong>{articles.length}</strong>
              <span>内容条目</span>
            </div>
            <div className="home-stat">
              <strong>{categories.length}</strong>
              <span>知识分类</span>
            </div>
            <div className="home-stat">
              <strong>{talkPages.length}</strong>
              <span>讨论页面</span>
            </div>
            <div className="home-stat">
              <strong>{didYouKnow.length}</strong>
              <span>你知道吗</span>
            </div>
          </div>
        </div>
        <div className="home-welcome-art" aria-hidden="true">
          <img src="/images/globe.svg" alt="" />
        </div>
      </section>

      <div className="home-category-strip">
        <span className="home-category-label">分类导航：</span>
        {categories.map((category) => (
          <Link key={category} className="category-chip" to={`/category/${encodeURIComponent(category)}`}>
            {category}
          </Link>
        ))}
      </div>

      <div className="home-grid">
        <div className="home-col-main">
          {featured ? (
            <section className="home-section">
              <div className="home-section-head">
                <h2>特色条目</h2>
                <Link to={`/wiki/${encodeURIComponent(featured.slug)}`}>查看条目 →</Link>
              </div>
              <div className="featured-card">
                <div className="featured-card-art">
                  <img src={`/images/${featured.infobox?.image || 'globe.svg'}`} alt="" />
                </div>
                <div className="featured-card-body">
                  <h3>
                    <Link to={`/wiki/${encodeURIComponent(featured.slug)}`}>{featured.title}</Link>
                  </h3>
                  {featuredState.status === 'loading' ? (
                    <p className="featured-loading">正在通过后端读取条目内容…</p>
                  ) : null}
                  {featuredState.status === 'error' ? (
                    <p className="featured-loading">{featuredState.error}</p>
                  ) : null}
                  {featuredState.status === 'ready' ? (
                    <div
                      className="featured-excerpt mw-parser-output"
                      onClick={(event) => {
                        const anchor = event.target.closest ? event.target.closest('a') : null;
                        if (!anchor) return;
                        const href = anchor.getAttribute('href') || '';
                        if (href.startsWith('#') && !href.startsWith('#/')) {
                          event.preventDefault();
                          const target = document.getElementById(href.slice(1));
                          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        }
                      }}
                      dangerouslySetInnerHTML={{ __html: featuredState.leadHtml }}
                    />
                  ) : null}
                  <div className="featured-meta">
                    <span>{(featured.categories || []).join(' · ')}</span>
                    <span>最后修订：{formatDate(featured.updatedAt, { time: false })}</span>
                  </div>
                </div>
              </div>
            </section>
          ) : null}

          <section className="home-section">
            <div className="home-section-head">
              <h2>条目精选</h2>
              <Link to="/special/all-pages">全部条目 →</Link>
            </div>
            <div className="article-card-grid">
              {recent.map((page) => (
                <Link
                  key={page.slug}
                  className="article-card"
                  to={`/wiki/${encodeURIComponent(page.slug)}`}
                >
                  <div className="article-card-cat">{(page.categories || ['条目'])[0]}</div>
                  <div className="article-card-title">{page.title}</div>
                  <p className="article-card-summary">{page.summary}</p>
                  <div className="article-card-foot">
                    <span>{relativeTime(page.updatedAt)}更新</span>
                    <span>{formatShortDate(page.updatedAt).split(' ')[0]}</span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        </div>

        <aside className="home-col-side">
          {didYouKnow.length ? (
            <section className="home-side-card">
              <h2>你知道吗？</h2>
              <ul className="dyk-list">
                {didYouKnow.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="home-side-card">
            <h2>参与维基</h2>
            <p>PrtCWiki 的内容保存在 GitHub 仓库中。使用 GitHub 账号登录后，即可像传统维基一样在站内直接编辑，并由后端代为提交。</p>
            <ol className="home-steps">
              <li>打开任意条目，点击“编辑”</li>
              <li>点击“使用 GitHub 登录”完成 OAuth 授权</li>
              <li>保存后由后端自动生成一条以你署名的提交记录</li>
            </ol>
            <div className="home-side-actions">
              <Link className="mw-button mw-button-primary mw-button-block" to="/wiki/Editing_Guide">
                阅读编辑指南
              </Link>
              <a className="mw-button mw-button-block" href={REPO_URL} target="_blank" rel="noreferrer">
                <GitHubIcon size={15} /> GitHub 数据仓库
              </a>
            </div>
          </section>

          <section className="home-side-card home-source-card">
            <h2>数据来源</h2>
            <p>本页的条目、分类、信息框与更新时间均由后端通过 GitHub API 实时读取自仓库：</p>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="external repo-link">
              {REPO_FULL_NAME}
            </a>
            <p className="home-source-note">
              内容更新无需重新部署站点；刷新页面即可读取仓库中的最新提交。索引最后更新于{' '}
              {formatShortDate(manifest?.updatedAt)}。
            </p>
          </section>
        </aside>
      </div>
    </article>
  );
}
