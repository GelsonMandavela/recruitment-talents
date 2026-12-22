import { useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import { iniciarSessao } from "../dados/authService"
import "./login.css"

export default function Login() {
    const [email, setEmail] = useState("")
    const [password, setPassword] = useState("")
    const [showPassword, setShowPassword] = useState(false)
    const [rememberMe, setRememberMe] = useState(false)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState("")
    const navigate = useNavigate()

    const handleSubmit = async (e) => {
        e.preventDefault()
        setError("")
        
        // Validação básica
        if (!email || !password) {
            setError("Por favor, preencha todos os campos")
            return
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            setError("Por favor, insira um e-mail válido")
            return
        }

        setLoading(true)
        try {
            const user = await iniciarSessao(email, password)
            navigate(user.role === 'rh' ? "/app/dashboard" : "/app/candidato")
        } catch (error) {
            console.error("Erro ao fazer login:", error)
            setError(error.message || "Erro ao fazer login. Tente novamente.")
            setLoading(false)
        }
    }

    return (
        
        
        <div className="login-page bg-body-secondary">
            <div className="login-box">
                <nav className="navbar fixed-top navbar-expand-lg">
                    <div className="container-fluid">
                        <div className="btn-group">
                            <button type="button" className="btn btn-primary key-toggle" onClick={(e) => { e.preventDefault(); navigate('/'); }}>
                                <b>Voltar</b>
                            </button>
                        </div>
                    </div>
                </nav>

                <Link to="/" className="app-brand app-login-brand">
                    <span className="app-brand-mark" aria-hidden="true">T</span>
                    <span>Talents <b>Connection</b></span>
                </Link>

                <div className="card">
                    <div className="card-body login-card-body">
                        <p className="login-box-msg">Acesse a sua conta</p>
                        
                        {error && (
                            <div className="alert alert-danger alert-dismissible fade show" role="alert">
                                {error}
                                <button type="button" className="btn-close" onClick={() => setError("")}></button>
                            </div>
                        )}

                        <form onSubmit={handleSubmit}>
                            <div className="input-group mb-3">
                                <span className="input-group-text login-input-icon" aria-hidden="true">
                                    <i className="bi bi-envelope"></i>
                                </span>
                                <input
                                    type="email"
                                    className="form-control"
                                    aria-label="E-mail"
                                    autoComplete="email"
                                    placeholder="E-mail"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    disabled={loading}
                                />
                            </div>

                            <div className="input-group mb-3">
                                <span className="input-group-text login-input-icon" aria-hidden="true">
                                    <i className="bi bi-lock-fill"></i>
                                </span>
                                <button
                                    type="button"
                                    className="btn login-password-toggle"
                                    aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                                    aria-pressed={showPassword}
                                    onClick={() => setShowPassword((visible) => !visible)}
                                    disabled={loading}
                                >
                                    <i className={`bi ${showPassword ? "bi-eye-slash" : "bi-eye"}`} aria-hidden="true"></i>
                                </button>
                                <input
                                    type={showPassword ? "text" : "password"}
                                    className="form-control"
                                    aria-label="Senha"
                                    autoComplete="current-password"
                                    placeholder="Senha"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    disabled={loading}
                                />
                            </div>

                            <div className="row">
                                <div className="col-8">
                                    <div className="form-check">
                                        <input
                                            className="form-check-input"
                                            type="checkbox"
                                            id="flexCheckDefault"
                                            checked={rememberMe}
                                            onChange={(e) => setRememberMe(e.target.checked)}
                                            disabled={loading}
                                        />
                                        <label className="form-check-label" htmlFor="flexCheckDefault">
                                            Lembre-se de mim
                                        </label>
                                    </div>
                                </div>
                                <div className="col-4">
                                    <div className="d-grid gap-2">
                                        <button
                                            type="submit"
                                            className="btn btn-primary"
                                            disabled={loading}
                                        >
                                            {loading ? "Entrando..." : "Entrar"}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </form>

                        <div className="social-auth-links text-center mb-3 d-grid gap-2">
                            <a href="#" className="btn btn-primary" onClick={(e) => e.preventDefault()}>
                                <i className="bi bi-facebook me-2"></i> Entrar com Facebook
                            </a>
                            <a href="#" className="btn btn-danger" onClick={(e) => e.preventDefault()}>
                                <i className="bi bi-google me-2"></i> Entrar com Google
                            </a>
                        </div>

                        <p className="mb-1">
                            <Link to="/app/reset_senha">Esqueci minha senha</Link>
                        </p>
                        <p className="mb-0">
                            <Link to="/app/nova_conta" className="text-center">
                                Criar uma nova conta
                            </Link>
                        </p>
                    </div>
                </div>
            </div>
        </div>
    )
}
