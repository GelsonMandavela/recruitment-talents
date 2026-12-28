import { BrowserRouter, Routes, Route, useLocation, Navigate, Outlet } from 'react-router-dom'
import { useEffect, useState } from 'react'
import Site from './site/site'
import Home from './app/home/home'
import Dashboard from './app/home/dashboard'
import Stakeholders from './app/home/stakeholders'
import Login from './app/login/login'
import Nova_Conta from './app/new_account/nova_conta'
import Reset_Senha from './app/reset_senha/reset_senha'
import Novo_Cliente from './app/components/new_client/novo_cliente'
import GestaoVagas from './app/hr/vacancies'
import CandidateDashboard from './app/candidate/dashboard'
import OrganizationSettings from './app/tenant/organization'
import { utilizadorAtual } from './app/dados/authService'
import './app/app-theme.css'

function RequireAuth({ role, tenantRoles }) {
  const [state, setState] = useState({
    loading: true,
    authenticated: false,
    error: '',
    user: null,
  })

  useEffect(() => {
    let active = true
    utilizadorAtual()
      .then((user) => {
        if (active) setState({ loading: false, authenticated: true, error: '', user })
      })
      .catch((error) => {
        if (!active) return
        if (error.status === 401) {
          setState({ loading: false, authenticated: false, error: '', user: null })
          return
        }
        console.error('Erro ao validar a sessão:', error)
        setState({
          loading: false,
          authenticated: false,
          error: 'Não foi possível validar a sessão.',
          user: null,
        })
      })

    return () => {
      active = false
    }
  }, [])

  if (state.loading) {
    return <p className="container mt-5" role="status">A validar sessão...</p>
  }
  if (state.error) {
    return <p className="container mt-5 alert alert-danger" role="alert">{state.error}</p>
  }
  if (!state.authenticated) {
    return <Navigate to="/login" replace />
  }
  if (role === 'rh' && state.user?.role !== 'rh') {
    return <Navigate to={state.user?.role === 'rh' ? '/app/dashboard' : '/app/candidato'} replace />
  }
  if (tenantRoles && !tenantRoles.includes(state.user?.tenantRole)) {
    return <Navigate to="/app/dashboard" replace />
  }
  return <Outlet />
}

function ScrollToTop() {
  const { pathname } = useLocation()
  const [mostrarBotao, setMostrarBotao] = useState(false)

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [pathname])

  useEffect(() => {
    const atualizarVisibilidade = () => setMostrarBotao(window.scrollY > 240)
    window.addEventListener('scroll', atualizarVisibilidade, { passive: true })
    atualizarVisibilidade()
    return () => window.removeEventListener('scroll', atualizarVisibilidade)
  }, [])

  return mostrarBotao ? (
    <button
      className="app-scroll-top"
      type="button"
      aria-label="Voltar ao topo"
      title="Voltar ao topo"
      onClick={() => window.scrollTo({ top: 0, left: 0, behavior: 'smooth' })}
    >
      <span aria-hidden="true">↑</span>
    </button>
  ) : null
}

function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <ScrollToTop />
      <Routes>
        <Route path='/' element={<Site />} />
        <Route path='/login' element={<Login />} />
        <Route path='/app/nova_conta' element={<Nova_Conta />} />
        <Route path='/app/reset_senha' element={<Reset_Senha />} />
        <Route element={<RequireAuth role="rh" />}>
          <Route path='/app' element={<Home />} />
          <Route path='/app/dashboard' element={<Dashboard />} />
          <Route element={<RequireAuth tenantRoles={['tenant_admin', 'hr_manager']} />}>
            <Route path='/app/clientes' element={<Stakeholders />} />
            <Route path='/app/novo_cliente' element={<Novo_Cliente />} />
          </Route>
          <Route path='/app/vagas' element={<Navigate to="/app/rh/vagas" replace />} />
          <Route path='/app/rh/vagas' element={<GestaoVagas />} />
          <Route path='/app/organizacao' element={<OrganizationSettings />} />
        </Route>
        <Route element={<RequireAuth role="candidato" />}>
          <Route path='/app/candidato' element={<CandidateDashboard />} />
        </Route>
      </Routes>
    </BrowserRouter>    
  )
}

export default App
