import './main_menu.css'
import { useEffect, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { terminarSessao, utilizadorAtual } from '../../dados/authService'

export default function Main_Menu(){
    const navigate = useNavigate()
    const [menuAberto, setMenuAberto] = useState(false)
    const [registroAberto, setRegistroAberto] = useState(false)
    const [saindo, setSaindo] = useState(false)
    const [erroSaida, setErroSaida] = useState('')
    const [isHr, setIsHr] = useState(null)

    useEffect(() => {
      let active = true
      utilizadorAtual()
        .then((user) => {
          if (active) setIsHr(user.role === 'rh')
        })
        .catch((error) => {
          console.error('Erro ao carregar permissões do menu:', error)
        })

      return () => {
        active = false
      }
    }, [])

    const fecharMenu = () => {
      setMenuAberto(false)
      setRegistroAberto(false)
    }

    const handleSair = async () => {
      setSaindo(true)
      setErroSaida('')
      try {
        await terminarSessao()
        fecharMenu()
        navigate('/login')
      } catch (error) {
        console.error('Erro ao terminar sessão:', error)
        setErroSaida('Não foi possível terminar a sessão. Tente novamente.')
      } finally {
        setSaindo(false)
      }
    }

    return (
      <nav className="navbar fixed-top navbar-expand-lg app-main-nav" aria-label="Navegação principal">
        <div className="container-fluid">
          <Link to="/" className="app-brand" aria-label="Talents Connection — página inicial" onClick={fecharMenu}>
            <span className="app-brand-mark" aria-hidden="true">T</span>
            <span>Talents <b>Connection</b></span>
          </Link>

          <button
            className="navbar-toggler"
            type="button"
            aria-controls="app-main-menu"
            aria-expanded={menuAberto}
            aria-label={menuAberto ? 'Fechar navegação' : 'Abrir navegação'}
            onClick={() => {
              setMenuAberto((aberto) => !aberto)
              setRegistroAberto(false)
            }}
          >
            <span className="navbar-toggler-icon"></span>
          </button>

          <div className={`collapse navbar-collapse app-nav-collapse${menuAberto ? ' show' : ''}`} id="app-main-menu">
            <ul className="navbar-nav app-nav-list">
              {isHr === false && (
                <li className="nav-item">
                  <NavLink to="/app/candidato" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} onClick={fecharMenu}>
                    A minha área
                  </NavLink>
                </li>
              )}
              {isHr && (
                <li className="nav-item">
                  <NavLink to="/app/dashboard" end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} onClick={fecharMenu}>
                    Dashboard
                  </NavLink>
                </li>
              )}
              {isHr && (
              <li className="nav-item">
                <NavLink to="/app/clientes" end className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} onClick={fecharMenu}>
                  Clientes
                </NavLink>
              </li>
              )}
              {isHr && (
                <li className="nav-item">
                  <NavLink to="/app/rh/vagas" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} onClick={fecharMenu}>
                    Gestão de vagas
                  </NavLink>
                </li>
              )}
              <li className="nav-item">
                <NavLink to="/#empresas" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`} onClick={fecharMenu}>
                  Contactos
                </NavLink>
              </li>
              {isHr && <li className="nav-item app-register-item">
                <button
                  type="button"
                  className={`nav-link app-register-toggle${registroAberto ? ' is-open' : ''}`}
                  aria-expanded={registroAberto}
                  aria-controls="app-registration-menu"
                  onClick={() => setRegistroAberto((aberto) => !aberto)}
                >
                  Registro <span className="app-nav-chevron" aria-hidden="true">⌄</span>
                </button>
                <ul className={`dropdown-menu app-registration-menu${registroAberto ? ' show' : ''}`} id="app-registration-menu">
                  <li><NavLink to="/app/novo_cliente" className="dropdown-item" onClick={fecharMenu}>Novo Cliente</NavLink></li>
                  <li><NavLink to="/app/clientes" className="dropdown-item" onClick={fecharMenu}>Lista de Clientes</NavLink></li>
                </ul>
              </li>}
              <li className="nav-item app-nav-logout-item">
                <button type="button" className="nav-link app-nav-logout" onClick={handleSair} disabled={saindo}>
                  {saindo ? 'A sair…' : 'Sair'}
                </button>
              </li>
            </ul>
            {erroSaida && <p className="app-nav-error" role="alert">{erroSaida}</p>}
          </div>
        </div>
      </nav>
    )
}