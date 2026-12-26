import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { listarVagasPublicadas } from '../app/dados/vagaService'
import './site.css'

const RENDER_APP_URL = 'https://recruitment-talents.onrender.com'

const services = [
  {
    icon: '01',
    title: 'Encontre oportunidades',
    description:
      'Descubra vagas alinhadas com a sua experiência e dê o próximo passo na sua carreira.',
    link: '#vagas',
    linkText: 'Explorar vagas',
  },
  {
    icon: '02',
    title: 'Desenvolva competências',
    description:
      'Prepare-se para novos desafios com formação prática orientada para o mercado.',
    link: '#formacao',
    linkText: 'Conhecer formação',
  },
  {
    icon: '03',
    title: 'Encontre talento',
    description:
      'Apoiamos organizações a identificar profissionais e a fortalecer as suas equipas.',
    link: '#empresas',
    linkText: 'Soluções para empresas',
  },
]

function AppLink({ isGitHubPages, to, ...props }) {
  return isGitHubPages
    ? <a href={`${RENDER_APP_URL}${to}`} {...props} />
    : <Link to={to} {...props} />
}

function Header({ isGitHubPages }) {
  return (
    <header className="site-header">
      <a className="site-brand" href="#inicio" aria-label="Talents Connection — início">
        <span className="site-brand-mark" aria-hidden="true">T</span>
        <span>Talents<span className="site-brand-accent">Connection</span></span>
      </a>

      <nav className="site-nav" aria-label="Navegação principal">
        <a href="#vagas">Vagas</a>
        <a href="#formacao">Formação</a>
        <a href="#empresas">Para empresas</a>
      </nav>

      <div className="site-header-actions">
        <AppLink isGitHubPages={isGitHubPages} className="site-login" to="/login">Entrar</AppLink>
        <AppLink isGitHubPages={isGitHubPages} className="site-button site-button-small" to="/app/nova_conta">Criar conta</AppLink>
      </div>
    </header>
  )
}

function Site() {
  const isGitHubPages = window.location.hostname.endsWith('.github.io')
  const [search, setSearch] = useState('')
  const [location, setLocation] = useState('')
  const [jobs, setJobs] = useState([])
  const [loadingJobs, setLoadingJobs] = useState(true)
  const [jobsError, setJobsError] = useState('')
  const loadJobs = useCallback(async () => {
    try {
      setJobsError('')
      setJobs(await listarVagasPublicadas())
    } catch (error) {
      console.error('Erro ao carregar vagas publicadas:', error)
      setJobsError('Não foi possível atualizar as vagas. Verifique a ligação e tente novamente.')
    } finally {
      setLoadingJobs(false)
    }
  }, [])

  useEffect(() => {
    if (isGitHubPages) {
      setJobsError('Esta página está no GitHub Pages, que não executa a API. Consulte vagas e crie a sua conta na aplicação publicada no Render.')
      setLoadingJobs(false)
      return undefined
    }

    loadJobs()
    const refreshInterval = window.setInterval(loadJobs, 60_000)
    window.addEventListener('focus', loadJobs)
    return () => {
      window.clearInterval(refreshInterval)
      window.removeEventListener('focus', loadJobs)
    }
  }, [isGitHubPages, loadJobs])

  const filteredJobs = useMemo(() => {
    const term = search.trim().toLocaleLowerCase()
    const place = location.trim().toLocaleLowerCase()
    if (!term && !place) return jobs

    return jobs.filter((job) =>
      (!term || `${job.titulo} ${job.empresa} ${job.localizacao} ${job.categoria} ${job.descricao}`
        .toLocaleLowerCase()
        .includes(term)) &&
      (!place || job.localizacao.toLocaleLowerCase().includes(place)),
    )
  }, [jobs, search, location])

  return (
    <div className="site-page">
      <Header isGitHubPages={isGitHubPages} />

      <main>
        <section className="site-hero" id="inicio">
          <div className="site-hero-copy">
            <p className="site-eyebrow"><span /> Talento que transforma</p>
            <h1>O próximo passo da sua carreira começa <span>aqui.</span></h1>
            <p className="site-hero-description">
              Ligamos pessoas a oportunidades e ajudamos empresas a construir
              equipas preparadas para o futuro.
            </p>
            <div className="site-hero-actions">
              <a className="site-button" href="#vagas">Encontrar oportunidades <span aria-hidden="true">↗</span></a>
              <a className="site-text-link" href="#empresas">Sou uma empresa</a>
            </div>
            <div className="site-hero-note">
              <span className="site-note-mark" aria-hidden="true">✦</span>
              <span>Carreiras, formação e talento num só lugar.</span>
            </div>
          </div>

          <div className="site-hero-art" aria-label="Ilustração abstrata de crescimento profissional" role="img">
            <div className="site-art-orbit site-art-orbit-one" />
            <div className="site-art-orbit site-art-orbit-two" />
            <div className="site-art-sun" />
            <div className="site-art-card site-art-card-top">
              <span className="site-art-card-icon">✦</span>
              <span><strong>Novos caminhos</strong><small>Começam com uma oportunidade</small></span>
            </div>
            <div className="site-art-person">
              <div className="site-person-head" />
              <div className="site-person-body" />
              <div className="site-person-arm" />
            </div>
            <div className="site-art-card site-art-card-bottom">
              <span className="site-art-check">✓</span>
              <span><strong>O seu talento</strong><small>Pronto para crescer</small></span>
            </div>
            <span className="site-art-spark site-art-spark-one">✳</span>
            <span className="site-art-spark site-art-spark-two">✦</span>
          </div>
        </section>

        <section className="site-search-section" aria-label="Pesquisar oportunidades">
          <form className="site-search" onSubmit={(event) => event.preventDefault()}>
            <label className="site-search-field">
              <span className="site-search-icon" aria-hidden="true">⌕</span>
              <span className="visually-hidden">Cargo, competência ou empresa</span>
              <input
                type="search"
                aria-label="Cargo, competência ou empresa"
                placeholder="Cargo, competência ou empresa"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <label className="site-search-field site-location-field">
              <span className="site-search-icon" aria-hidden="true">⌖</span>
              <span className="visually-hidden">Localização</span>
              <input
                type="text"
                aria-label="Localização"
                placeholder="Localização"
                value={location}
                onChange={(event) => setLocation(event.target.value)}
              />
            </label>
            <a className="site-button site-search-button" href="#vagas">Pesquisar vagas</a>
          </form>
          <p>Explore oportunidades de trabalho e formação em Angola.</p>
        </section>

        <section className="site-services site-section" aria-labelledby="services-title">
          <div className="site-section-heading">
            <div>
              <p className="site-eyebrow">Um espaço para crescer</p>
              <h2 id="services-title">Oportunidades para cada etapa.</h2>
            </div>
            <p className="site-heading-aside">
              Apoiamos profissionais e organizações a alcançar os seus objetivos.
            </p>
          </div>
          <div className="site-service-grid">
            {services.map((service) => (
              <article className="site-service-card" key={service.title}>
                <span className="site-service-number">{service.icon}</span>
                <h3>{service.title}</h3>
                <p>{service.description}</p>
                <a href={service.link}>{service.linkText} <span aria-hidden="true">→</span></a>
              </article>
            ))}
          </div>
        </section>

        <section className="site-jobs site-section" id="vagas" aria-labelledby="jobs-title">
          <div className="site-section-heading">
            <div>
              <p className="site-eyebrow">Oportunidades</p>
              <h2 id="jobs-title">Vagas em destaque</h2>
            </div>
            <span className="site-preview-label">Atualizadas automaticamente</span>
          </div>
          {jobsError && (
            <p className="site-demo-note" role="alert">
              {isGitHubPages ? (
                <>
                  Esta página está no GitHub Pages, que não executa a API. Consulte vagas
                  e crie a sua conta na aplicação publicada no Render.{' '}
                  <a href={`${RENDER_APP_URL}/`}>Abrir aplicação no Render</a>
                </>
              ) : jobsError}
            </p>
          )}
          <div className="site-job-list">
            {loadingJobs ? (
              <p className="site-empty-jobs" role="status">A carregar vagas...</p>
            ) : filteredJobs.length > 0 ? filteredJobs.map((job) => (
              <article className="site-job-card" key={job.id}>
                <div className="site-company-avatar" aria-hidden="true">{job.categoria.slice(0, 1)}</div>
                <div className="site-job-main">
                  <span className="site-job-category">{job.categoria}</span>
                  <h3>{job.titulo}</h3>
                  <p>{job.empresa} <span>·</span> {job.localizacao}</p>
                  {job.descricao && <p className="site-job-description">{job.descricao}</p>}
                </div>
                <span className="site-job-type">{job.tipo}</span>
                <AppLink isGitHubPages={isGitHubPages} className="site-job-arrow" to="/app/nova_conta" aria-label={`Criar conta para candidatar-se a ${job.titulo}`}>↗</AppLink>
              </article>
            )) : jobs.length === 0 && !jobsError ? (
              <p className="site-empty-jobs">Ainda não há vagas publicadas. Volte em breve.</p>
            ) : jobsError && jobs.length === 0 ? (
              <button className="site-button site-button-outline" type="button" onClick={loadJobs}>
                Tentar novamente
              </button>
            ) : (
              <p className="site-empty-jobs">Não encontrámos vagas para essa pesquisa. Experimente outro termo.</p>
            )}
          </div>
          <AppLink isGitHubPages={isGitHubPages} className="site-button site-button-outline" to="/app/nova_conta">Criar perfil de candidato <span aria-hidden="true">→</span></AppLink>
        </section>

        <section className="site-learning" id="formacao">
          <div className="site-learning-art" aria-hidden="true">
            <div className="site-learning-shape">
              <span className="site-learning-star">✳</span>
              <span className="site-learning-line" />
              <span className="site-learning-dot" />
            </div>
          </div>
          <div className="site-learning-copy">
            <p className="site-eyebrow">Aprender. Evoluir. Avançar.</p>
            <h2>Invista hoje nas competências de amanhã.</h2>
            <p>
              Formação profissional para quem quer crescer e para empresas que
              querem preparar as suas equipas.
            </p>
            <AppLink isGitHubPages={isGitHubPages} className="site-button" to="/app/nova_conta">Descobrir formação <span aria-hidden="true">↗</span></AppLink>
          </div>
        </section>

        <section className="site-company-cta" id="empresas">
          <div>
            <p className="site-eyebrow">Para organizações</p>
            <h2>Vamos encontrar o talento certo para a sua equipa.</h2>
          </div>
          <AppLink isGitHubPages={isGitHubPages} className="site-button site-button-light" to="/login">Fale connosco <span aria-hidden="true">↗</span></AppLink>
        </section>
      </main>

      <footer className="site-footer">
        <a className="site-brand site-footer-brand" href="#inicio">
          <span className="site-brand-mark" aria-hidden="true">T</span>
          <span>Talents<span className="site-brand-accent">Connection</span></span>
        </a>
        <p>Ligamos talento a novas possibilidades.</p>
        <span>© {new Date().getFullYear()} Talents Connection</span>
        <a className="site-footer-credit" href="mailto:gelsonmandavela90@gmail.com">
          Desenvolvido por gelsonmandavela90@gmail.com
        </a>
      </footer>
    </div>
  )
}

export default Site
