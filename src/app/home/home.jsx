import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { iniciarSessao } from '../dados/authService';
import './home.css';

export default function Home() {
  const navigate = useNavigate();
  
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    rememberMe: false,
  });

  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [mensagem, setMensagem] = useState({
    tipo: '', // 'sucesso' ou 'erro'
    texto: '',
  });

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setMensagem({ tipo: '', texto: '' }); // Limpa mensagens anteriores

    // Validação básica
    if (!formData.email || !formData.password) {
      setMensagem({
        tipo: 'erro',
        texto: 'Por favor, preencha todos os campos obrigatórios.',
      });
      setIsLoading(false);
      return;
    }

    try {
      await iniciarSessao(formData.email, formData.password);

      // Armazena preferência de "Lembrar-me"
      if (formData.rememberMe) {
        localStorage.setItem('rememberMe', 'true');
        localStorage.setItem('userEmail', formData.email);
      } else {
        localStorage.removeItem('rememberMe');
        localStorage.removeItem('userEmail');
      }

      // Exibe mensagem de sucesso brevemente
      setMensagem({
        tipo: 'sucesso',
        texto: 'Login realizado com sucesso! Redirecionando...',
      });

      // Redireciona após 1.5 segundos
      setTimeout(() => {
        navigate('/app/dashboard');
      }, 1500);
    } catch (error) {
      console.error('Erro no login:', error);
      setMensagem({
        tipo: 'erro',
        texto: error.message || 'Não foi possível iniciar sessão. Tente novamente.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="login-page bg-body-secondary">
      <div className="login-box">
        {/* Logo */}
        <div className="login-logo">
          <Link to="/" className="app-brand">
            <span className="app-brand-mark" aria-hidden="true">T</span>
            <span>Talents <b>Connection</b></span>
          </Link>
        </div>

        {/* Card do Formulário */}
        <div className="card">
          <div className="card-body login-card-body">
            <p className="login-box-msg">Faça login para iniciar sua sessão</p>

            {/* Mensagens de Erro ou Sucesso */}
            {mensagem.texto && (
              <div
                className={`alert ${
                  mensagem.tipo === 'sucesso' ? 'alert-success' : 'alert-danger'
                } alert-dismissible fade show mt-3`}
                role="alert"
              >
                {mensagem.texto}
                <button
                  type="button"
                  className="btn-close"
                  onClick={() => setMensagem({ tipo: '', texto: '' })}
                  aria-label="Close"
                ></button>
              </div>
            )}

            {/* Formulário de Login */}
            <form onSubmit={handleSubmit}>
              {/* Campo de Email */}
              <div className="input-group mb-3">
                <input
                  type="email"
                  className="form-control"
                  placeholder="Email"
                  name="email"
                  value={formData.email}
                  onChange={handleInputChange}
                  required
                  disabled={isLoading}
                />
                <div className="input-group-text">
                  <span className="bi bi-envelope"></span>
                </div>
              </div>

              {/* Campo de Senha */}
              <div className="input-group mb-3">
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="form-control"
                  placeholder="Senha"
                  name="password"
                  value={formData.password}
                  onChange={handleInputChange}
                  required
                  disabled={isLoading}
                />
                <button
                  type="button"
                  className="btn login-password-toggle"
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((visible) => !visible)}
                  disabled={isLoading}
                >
                  <i className={`bi ${showPassword ? 'bi-eye-slash' : 'bi-eye'}`} aria-hidden="true"></i>
                </button>
              </div>

              {/* Checkbox e Botão */}
              <div className="row">
                <div className="col-8">
                  <div className="form-check">
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id="rememberMe"
                      name="rememberMe"
                      checked={formData.rememberMe}
                      onChange={handleInputChange}
                      disabled={isLoading}
                    />
                    <label className="form-check-label" htmlFor="rememberMe">
                      Lembrar-me
                    </label>
                  </div>
                </div>

                <div className="col-4">
                  <div className="d-grid gap-2">
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={isLoading}
                    >
                      {isLoading ? (
                        <>
                          <span
                            className="spinner-border spinner-border-sm me-2"
                            role="status"
                            aria-hidden="true"
                          ></span>
                          Entrando...
                        </>
                      ) : (
                        'Entrar'
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </form>

            {/* Separador */}
            <div className="social-auth-links text-center mb-3 d-grid gap-2">
              <p>- OU -</p>

              <span className="text-muted">Autenticação segura da plataforma</span>
            </div>

            {/* Links Adicionais */}
            <p className="mb-1">
              <Link to="/app/reset_senha">Esqueci minha senha</Link>
            </p>
            <p className="mb-0">
              <Link to="/app/nova_conta" className="text-center">
                Registrar uma nova conta
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
