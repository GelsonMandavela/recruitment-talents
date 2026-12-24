import './reset_senha.css';
import { Link } from 'react-router-dom';
import { useState } from 'react';
import { redefinirSenha } from '../dados/authService';

export default function Reset_Senha(){

    const [email, setEmail] = useState('');
    const [codigoRecuperacao, setCodigoRecuperacao] = useState('');
    const [senha, setSenha] = useState('');
    const [confirmarSenha, setConfirmarSenha] = useState('');
    const [mostrarSenha, setMostrarSenha] = useState(false);
    const [mostrarConfirmarSenha, setMostrarConfirmarSenha] = useState(false);
    const [mensagem, setMensagem] = useState('');
    const [estaAProcessar, setEstaAProcessar] = useState(false);

    async function Regain(event){
      event.preventDefault();
      setMensagem('');
      if (senha !== confirmarSenha) {
        setMensagem('As senhas não coincidem.');
        return;
      }

      setEstaAProcessar(true);
      try {
        await redefinirSenha(email, codigoRecuperacao, senha);
        setMensagem('Senha alterada. Inicie sessão com a nova senha.');
        setCodigoRecuperacao('');
        setSenha('');
        setConfirmarSenha('');
      } catch (error) {
        console.error('Erro ao redefinir a senha:', error);
        setMensagem(error.message || 'Não foi possível redefinir a senha.');
      } finally {
        setEstaAProcessar(false);
      }
    }
    return (
    <section className='general'>
      <nav className="account-back-nav" aria-label="Navegação da conta">
        <Link to="/" className="account-back-link">← Voltar</Link>
      </nav>
      <div className='form-container'>
        <h1>Recuperação de Senha</h1>
      </div>

        <div className="d-flex align-items-center text-center form-container">        
            <form className="form-Login" onSubmit={Regain}>
             <div className="app-form-mark" aria-hidden="true">TC</div>

              <div className="form-floating">
                <input
              onChange={(e) => setEmail(e.target.value)}
              type="email"
              className="form-control"
              id="floatingInput"
              placeholder=" "
              value={email}
              required
              disabled={estaAProcessar}
            />  
                <label htmlFor="floatingInput">E-mail</label>
              </div>

              <div className="form-floating">
                <input
                  onChange={(e) => setCodigoRecuperacao(e.target.value)}
                  type="text"
                  className="form-control"
                  id="recoveryCode"
                  placeholder=" "
                  value={codigoRecuperacao}
                  required
                  disabled={estaAProcessar}
                />
                <label htmlFor="recoveryCode">Código de recuperação</label>
              </div>

              <div className="form-floating password-field">
                <input
                  onChange={(e) => setSenha(e.target.value)}
                  type={mostrarSenha ? 'text' : 'password'}
                  className="form-control"
                  id="newPassword"
                  placeholder=" "
                  value={senha}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  disabled={estaAProcessar}
                />
                <label htmlFor="newPassword">Nova senha</label>
                <button
                  type="button"
                  className="password-toggle"
                  aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                  aria-pressed={mostrarSenha}
                  onClick={() => setMostrarSenha((visible) => !visible)}
                  disabled={estaAProcessar}
                >
                  <i className={`bi ${mostrarSenha ? 'bi-eye-slash' : 'bi-eye'}`} aria-hidden="true"></i>
                </button>
              </div>

              <div className="form-floating password-field">
                <input
                  onChange={(e) => setConfirmarSenha(e.target.value)}
                  type={mostrarConfirmarSenha ? 'text' : 'password'}
                  className="form-control"
                  id="confirmNewPassword"
                  placeholder=" "
                  value={confirmarSenha}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  disabled={estaAProcessar}
                />
                <label htmlFor="confirmNewPassword">Confirmar nova senha</label>
                <button
                  type="button"
                  className="password-toggle"
                  aria-label={mostrarConfirmarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                  aria-pressed={mostrarConfirmarSenha}
                  onClick={() => setMostrarConfirmarSenha((visible) => !visible)}
                  disabled={estaAProcessar}
                >
                  <i className={`bi ${mostrarConfirmarSenha ? 'bi-eye-slash' : 'bi-eye'}`} aria-hidden="true"></i>
                </button>
              </div>

              <button className="btn btn-primary w-100 py-2" type="submit" disabled={estaAProcessar}>
                {estaAProcessar ? 'A redefinir...' : 'Redefinir senha'}
              </button>

              {mensagem && (
                <div className={`alert ${mensagem.startsWith('Senha alterada') ? 'alert-success' : 'alert-danger'} mt-3`} role="alert">
                  {mensagem}
                </div>
              )}

                        <div className='login-link mt-5'>
                            <Link to="/app" className="mx-3">Efetuar Login </Link>
                            <Link to="/app/nova_conta" className="mx-4">Criar Conta </Link>
                        </div>

                         <p className="mt-5 mb-3 text-body-secondary" /*_msttexthash="1359306" _msthash="13"*/>© Desenvolvido por Gelson Mandavela-2025</p>
            </form>        
        </div>
    </section>
    )
}