import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { REPO_FULL_NAME, REPO_URL } from '../config.js';
import { useWiki } from '../context/WikiContext.jsx';
import { formatDate, getTalkSubjectSlug, isTalkPage, normalizeKey, safeDecode } from '../lib/utils.js';
import { AuthPanel } from './AuthPanel.jsx';
import {
  CloseIcon,
  ExternalIcon,
  GitHubIcon,
  ListIcon,
  MenuIcon,
  PlusIcon,
  SearchIcon,
  UserIcon,
} from './Icons.jsx';

const SPECIAL_TITLES = {
  'all-pages': '所有页面',
  'recent-changes': '最近更改',
  search: '搜索结果',
  random: '随机条目',
};

function findTalkPageFor(page, pages) {
  if (!page) return null;
  const key = normalizeKey(page.slug);
  return (
    pages.find((item) => {
      if (!isTalkPage(item)) return false;
      const subject = item.subjectSlug || (item.slug?.startsWith('Talk_') ? item.slug.slice(5) : '');
      return normalizeKey(subject) === key;
    }) || null
  );
}

function buildTabs({ pathname, segments, first, pages, findPageBySlug }) {
  const tabKindMap = {
    wiki: 'article',
    edit: 'edit',
    history: 'history',
    revision: 'revision',
    new: 'new',
  };

  if (!first) {
    return {
      left: [{ label: '首页', to: '/', active: true }],
      right: [],
      currentPage: null,
      kind: 'home',
    };
  }

  if (first === 'new') {
    return {
      left: [{ label: '创建条目', to: pathname, active: true }],
      right: [],
      currentPage: null,
      kind: 'new',
    };
  }

  if (tabKindMap[first]) {
    const kind = tabKindMap[first];
    const slug = segments[1] || '';
    const page = findPageBySlug(slug);
    if (page) {
      const talk = isTalkPage(page);
      const subjectSlug = talk ? getTalkSubjectSlug(page) : page.slug;
      const subjectPage = talk ? findPageBySlug(subjectSlug) : page;
      const talkPage = talk ? page : findTalkPageFor(page, pages);
      const articleTitle = talk ? subjectPage?.title || subjectSlug.replace(/_/g, ' ') : page.title;
      const subjectSlugForHref = talk ? subjectPage?.slug || subjectSlug || page.slug : page.slug;
      const talkTitle = talk ? page.title : `讨论:${articleTitle}`;
      const talkSlug = talk ? page.slug : talkPage?.slug || `Talk_${page.slug}`;
      const talkHref = talkPage
        ? `/wiki/${encodeURIComponent(talkPage.slug)}`
        : `/new?title=${encodeURIComponent(talkTitle)}&slug=${encodeURIComponent(talkSlug)}`;
      const left = [
        {
          label: '条目',
          to: `/wiki/${encodeURIComponent(subjectSlugForHref)}`,
          active: !talk,
        },
        {
          label: '讨论',
          to: talkHref,
          active: talk,
          red: !talkPage,
        },
      ];
      const right = [
        {
          label: '阅读',
          to: `/wiki/${encodeURIComponent(page.slug)}`,
          active: kind === 'article' || kind === 'revision',
        },
        {
          label: '编辑',
          to: `/edit/${encodeURIComponent(page.slug)}`,
          active: kind === 'edit',
        },
        {
          label: '查看历史',
          to: `/history/${encodeURIComponent(page.slug)}`,
          active: kind === 'history',
        },
      ];
      return { left, right, currentPage: page, kind };
    }

    const talk = slug.startsWith('Talk_') || slug.startsWith('讨论:');
    const subjectSlug = talk ? slug.replace(/^Talk_/, '').replace(/^讨论:/, '') : '';
    const subjectPage = talk
      ? findPageBySlug(subjectSlug) || pages.find((item) => normalizeKey(item.title) === normalizeKey(subjectSlug))
      : null;
    const missingTitle = talk
      ? subjectPage
        ? `讨论:${subjectPage.title}`
        : `讨论:${subjectSlug.replace(/_/g, ' ') || '条目'}`
      : slug.replace(/_/g, ' ') || '未知页面';
    const missingSlug = slug || missingTitle.replace(/\s+/g, '_');
    const createHref = `/new?title=${encodeURIComponent(missingTitle)}&slug=${encodeURIComponent(missingSlug)}`;
    const subjectSlugForHref = talk ? (subjectPage?.slug || subjectSlug || slug) : missingSlug;
    const left = [
      {
        label: '条目',
        to: `/wiki/${encodeURIComponent(subjectSlugForHref)}`,
        active: !talk,
      },
      {
        label: '讨论',
        to: talk ? `/wiki/${encodeURIComponent(missingSlug)}` : createHref,
        active: talk,
        red: !talk,
      },
    ];
    const right = [
      {
        label: '阅读',
        to: `/wiki/${encodeURIComponent(missingSlug)}`,
        active: kind === 'article' || kind === 'revision',
      },
      {
        label: kind === 'edit' ? '创建本页' : '创建页面',
        to: createHref,
        active: kind === 'edit' || kind === 'history',
        red: true,
      },
    ];
    return { left, right, currentPage: null, kind };
  }

  let specialTitle = '特殊页面';
  if (first === 'special') {
    specialTitle = SPECIAL_TITLES[segments[1]] || '特殊页面';
  } else if (first === 'category') {
    specialTitle = `分类:${segments[1] || ''}`;
  }
  return {
    left: [{ label: specialTitle, to: pathname, active: true }],
    right: [],
    currentPage: null,
    kind: 'special',
  };
}

function TabList({ tabs }) {
  return tabs.map((tab) => (
    <Link
      key={`${tab.label}-${tab.to}`}
      to={tab.to}
      className={`wiki-tab ${tab.active ? 'active' : ''} ${tab.red ? 'new' : ''}`}
      aria-current={tab.active ? 'page' : undefined}
    >
      {tab.label}
    </Link>
  ));
}

export default function Shell({ children }) {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    site,
    manifest,
    pages,
    articles,
    user,
    signOut,
    findPageBySlug,
  } = useWiki();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');

  const segments = useMemo(
    () => location.pathname.split('/').filter(Boolean).map((segment) => safeDecode(segment)),
    [location.pathname],
  );
  const first = segments[0] || '';
  const tabs = useMemo(
    () => buildTabs({ pathname: location.pathname, segments, first, pages, findPageBySlug }),
    [location.pathname, segments, first, pages, findPageBySlug],
  );

  useEffect(() => {
    setSidebarOpen(false);
    window.scrollTo({ top: 0, left: 0 });
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!authOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setAuthOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authOpen]);

  const closeSidebar = () => setSidebarOpen(false);

  const handleSearch = (event) => {
    event.preventDefault();
    const q = searchValue.trim();
    closeSidebar();
    if (q) navigate(`/special/search?q=${encodeURIComponent(q)}`);
    else navigate('/special/search');
  };

  const goRandom = () => {
    closeSidebar();
    if (!articles.length) return;
    const target = articles[Math.floor(Math.random() * articles.length)];
    navigate(`/wiki/${encodeURIComponent(target.slug)}`);
  };

  const siteName = site?.name || 'PrtCWiki';
  const currentPage = tabs.currentPage;
  let lastModifiedLine = `内容由本站后端通过 GitHub API 读取自仓库 ${REPO_FULL_NAME}。`;
  if (currentPage) {
    lastModifiedLine = `本页面最后修订于 ${formatDate(currentPage.updatedAt)}。`;
  } else if (tabs.kind === 'home' && manifest?.updatedAt) {
    lastModifiedLine = `本站内容最后更新于 ${formatDate(manifest.updatedAt)}。`;
  }

  return (
    <div className={`wiki-shell ${sidebarOpen ? 'sidebar-open' : ''}`}>
      <aside className="wiki-sidebar" id="wiki-sidebar" aria-label="站点导航">
        <div className="sidebar-logo">
          <Link to="/" className="sidebar-logo-link" onClick={closeSidebar}>
            <img src="/images/globe.svg" alt="" className="sidebar-logo-img" />
            <span className="sidebar-wordmark">{siteName}</span>
            <span className="sidebar-tagline">{site?.tagline || '自由的维基百科风格知识库'}</span>
          </Link>
        </div>

        <form className="sidebar-search" onSubmit={handleSearch} role="search">
          <input
            type="search"
            value={searchValue}
            onChange={(event) => setSearchValue(event.target.value)}
            placeholder={`搜索 ${siteName}`}
            aria-label={`搜索 ${siteName}`}
          />
          <button type="submit" aria-label="搜索">
            <SearchIcon size={15} />
          </button>
        </form>

        <nav className="sidebar-panel" aria-label="导航">
          <h3>导航</h3>
          <ul>
            <li>
              <Link to="/" onClick={closeSidebar}>
                首页
              </Link>
            </li>
            <li>
              <button type="button" className="sidebar-link-button" onClick={goRandom}>
                随机条目
              </button>
            </li>
            <li>
              <Link to="/special/recent-changes" onClick={closeSidebar}>
                最近更改
              </Link>
            </li>
            <li>
              <Link to="/special/all-pages" onClick={closeSidebar}>
                所有页面
              </Link>
            </li>
            <li>
              <Link to="/special/search" onClick={closeSidebar}>
                搜索条目
              </Link>
            </li>
          </ul>
        </nav>

        <nav className="sidebar-panel" aria-label="参与">
          <h3>参与</h3>
          <ul>
            <li>
              <Link to="/new" onClick={closeSidebar}>
                新建条目
              </Link>
            </li>
            <li>
              <Link to="/wiki/Editing_Guide" onClick={closeSidebar}>
                编辑指南
              </Link>
            </li>
            <li>
              <Link to="/wiki/Wiki_Syntax" onClick={closeSidebar}>
                Wiki语法
              </Link>
            </li>
            <li>
              <Link to="/wiki/Talk_Wikipedia" onClick={closeSidebar}>
                讨论页示例
              </Link>
            </li>
          </ul>
        </nav>

        <nav className="sidebar-panel" aria-label="工具">
          <h3>工具</h3>
          <ul>
            {currentPage ? (
              <li>
                <Link to={`/history/${encodeURIComponent(currentPage.slug)}`} onClick={closeSidebar}>
                  查看历史
                </Link>
              </li>
            ) : null}
            {currentPage ? (
              <li>
                <Link to={`/edit/${encodeURIComponent(currentPage.slug)}`} onClick={closeSidebar}>
                  编辑本页
                </Link>
              </li>
            ) : null}
            <li>
              <Link to="/wiki/Static_Website" onClick={closeSidebar}>
                本站架构
              </Link>
            </li>
            <li>
              <a href={REPO_URL} target="_blank" rel="noreferrer">
                数据仓库 <ExternalIcon size={11} />
              </a>
            </li>
          </ul>
        </nav>

        <div className="sidebar-panel sidebar-auth">
          {user ? (
            <>
              <h3>账户</h3>
              <div className="sidebar-user">
                {user.avatarUrl ? (
                  <img className="auth-avatar auth-avatar-small" src={user.avatarUrl} alt="" width={16} height={16} referrerPolicy="no-referrer" />
                ) : (
                  <UserIcon size={13} />
                )}{' '}
                {user.name || user.login}
              </div>
              <button type="button" className="sidebar-link-button" onClick={signOut}>
                退出登录
              </button>
            </>
          ) : (
            <>
              <h3>账户</h3>
              <button
                type="button"
                className="sidebar-link-button sidebar-login-link"
                onClick={() => {
                  closeSidebar();
                  setAuthOpen(true);
                }}
              >
                登录以编辑
              </button>
            </>
          )}
        </div>

        <div className="sidebar-footnote">
          内容托管于{' '}
          <a href={REPO_URL} target="_blank" rel="noreferrer">
            GitHub
          </a>
          <br />
          站点由 Trae 托管
        </div>
      </aside>

      {sidebarOpen ? (
        <div className="wiki-sidebar-backdrop" role="presentation" onClick={closeSidebar} />
      ) : null}

      <div className="wiki-main">
        <header className="wiki-mobile-bar">
          <button
            type="button"
            className="icon-button"
            aria-label="打开导航菜单"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen((value) => !value)}
          >
            {sidebarOpen ? <CloseIcon size={22} /> : <MenuIcon size={22} />}
          </button>
          <Link to="/" className="mobile-brand">
            <img src="/favicon.svg" alt="" />
            <span>{siteName}</span>
          </Link>
          <Link to="/special/search" className="icon-button" aria-label="搜索">
            <SearchIcon size={20} />
          </Link>
        </header>

        <div className="wiki-personal-bar">
          <div className="personal-links">
            {user ? (
              <>
                <span className="personal-user" title={`已通过 GitHub 登录：@${user.login}`}>
                  {user.avatarUrl ? (
                    <img className="auth-avatar auth-avatar-small" src={user.avatarUrl} alt="" width={16} height={16} referrerPolicy="no-referrer" />
                  ) : (
                    <UserIcon size={13} />
                  )}{' '}
                  {user.name || user.login}
                </span>
                <button type="button" className="personal-link-button" onClick={signOut}>
                  退出
                </button>
              </>
            ) : (
              <>
                <span className="personal-muted">未登录</span>
                <button type="button" className="personal-link-button personal-login" onClick={() => setAuthOpen(true)}>
                  登录
                </button>
              </>
            )}
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="personal-repo-link">
              <GitHubIcon size={13} /> 数据仓库
            </a>
          </div>
        </div>

        <div className="wiki-tabs-row">
          <nav className="wiki-tabs wiki-tabs-left" aria-label="页面命名空间">
            <TabList tabs={tabs.left} />
          </nav>
          <nav className="wiki-tabs wiki-tabs-right" aria-label="页面操作">
            <TabList tabs={tabs.right} />
          </nav>
        </div>

        <div className="wiki-content-wrapper">
          <main className="wiki-content" id="content">
            {children}
          </main>

          <footer className="wiki-footer">
            <div className="footer-line">{lastModifiedLine}</div>
            <div className="footer-line">
              除非另有说明，本站的全部文字在{' '}
              <a href={site?.licenseUrl || 'https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hans'} target="_blank" rel="noreferrer" className="external">
                {site?.license || '知识共享 署名-相同方式共享 4.0 协议'}
              </a>{' '}
              之条款下提供。
            </div>
            <div className="footer-line footer-links">
              <Link to="/special/all-pages">
                <ListIcon size={12} /> 所有页面
              </Link>
              <Link to="/new">
                <PlusIcon size={12} /> 新建条目
              </Link>
              <a href={REPO_URL} target="_blank" rel="noreferrer">
                <GitHubIcon size={12} /> {REPO_FULL_NAME}
              </a>
              <span>站点由 Trae 托管</span>
            </div>
          </footer>
        </div>
      </div>

      {authOpen ? (
        <div
          className="auth-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setAuthOpen(false);
          }}
        >
          <div className="auth-modal" role="dialog" aria-modal="true" aria-label="使用 GitHub 登录">
            <div className="auth-modal-head">
              <h2>使用 GitHub 登录</h2>
              <button type="button" className="icon-button" onClick={() => setAuthOpen(false)} aria-label="关闭登录窗口">
                <CloseIcon size={20} />
              </button>
            </div>
            <AuthPanel compact onSuccess={() => setAuthOpen(false)} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
