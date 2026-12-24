import { useState } from 'react';
import './nova_conta.css';
import { Link } from 'react-router-dom';
import { registarUtilizador } from '../dados/authService';

export default function Nova_Conta(){

    const [email, setEmail] = useState('');
    const [senha, setSenha] = useState('');
    const [confirmarSenha, setConfirmarSenha] = useState('');
    const [mostrarSenha, setMostrarSenha] = useState(false);
    const [mostrarConfirmarSenha, setMostrarConfirmarSenha] = useState(false);
    const [mensagem, setMensagem] = useState('');
    const [tipoMensagem, setTipoMensagem] = useState(''); // Para 'alert-success' ou 'alert-danger'
    const [codigoRecuperacao, setCodigoRecuperacao] = useState('');
    const [estaRegistando, setEstaRegistando] = useState(false);

async function CadastrarUsuario(e) {
        e.preventDefault();

        setMensagem('');
        setTipoMensagem('');
        setCodigoRecuperacao('');

        if (!email || !senha) {
            setMensagem('Informe o e-mail e a senha para continuar!');
            setTipoMensagem('alert-danger');
            return;
        }
        if (senha !== confirmarSenha) {
            setMensagem('As palavras-passe não coincidem.');
            setTipoMensagem('alert-danger');
            return;
        }
        setEstaRegistando(true);
        try {
            const user = await registarUtilizador(email, senha);
            setCodigoRecuperacao(user.recoveryCode);
            setMensagem(`Conta criada para ${user.email}. Guarde o código de recuperação abaixo; ele só será apresentado uma vez.`);
            setTipoMensagem('alert-success');
        } catch (error) {
            console.error('Erro ao criar utilizador:', error);
            setTipoMensagem('alert-danger');
            setMensagem(error.message || 'Não foi possível criar a conta. Tente novamente.');
        } finally {
            setEstaRegistando(false);
        }
    }
    return (
    <section className='general'>
        <nav className="account-back-nav" aria-label="Navegação da conta">
            <Link to="/" className="account-back-link">← Voltar</Link>
        </nav>
        <div className='form-container'>
                <h1>Crie sua conta de forma fácil e segura!</h1>
        </div>

        <div className="d-flex align-items-center text-center form-container">
{/* Use onSubmit no form e type="submit" no botão */}                
            <form className="form-Login" onSubmit={CadastrarUsuario}>                
             
             <div className="app-form-mark" aria-hidden="true">TC</div>

              <div className="form-floating">
                <input
                            onChange={(e) => setEmail(e.target.value)}
                            type="email"
                            className="form-control"
                            id="registerEmail"
                            placeholder=" "
                            value={email} // Garante que o input reflita o estado
                            required
                                            /*_mstplaceholder="299455" _msthash="7"*//>
                <label htmlFor="registerEmail" /*_msttexthash="441363" _msthash="8"*/>E-mail</label> </div>
                
                 <div className="form-floating password-field">
                        <input
                            onChange={(e) => setSenha(e.target.value)}
                            type={mostrarSenha ? 'text' : 'password'}
                            className="form-control"
                            id="registerPassword"
                            placeholder=" "
                            value={senha}
                            autoComplete="new-password"
                            required
                        />
                        <label htmlFor="registerPassword">Palavra-passe</label>
                        <button
                            type="button"
                            className="password-toggle"
                            aria-label={mostrarSenha ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
                            aria-pressed={mostrarSenha}
                            onClick={() => setMostrarSenha((visible) => !visible)}
                            disabled={estaRegistando}
                        >
                            <i className={`bi ${mostrarSenha ? 'bi-eye-slash' : 'bi-eye'}`} aria-hidden="true"></i>
                        </button>
                 </div>

                     <div className="form-floating password-field">
                        <input
                            onChange={(e) => setConfirmarSenha(e.target.value)}
                            type={mostrarConfirmarSenha ? 'text' : 'password'}
                            className="form-control"
                            id="confirmPassword"
                            placeholder=" "
                            value={confirmarSenha}
                            autoComplete="new-password"
                            required
                        />
                        <label htmlFor="confirmPassword">Confirmar palavra-passe</label>
                        <button
                            type="button"
                            className="password-toggle"
                            aria-label={mostrarConfirmarSenha ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
                            aria-pressed={mostrarConfirmarSenha}
                            onClick={() => setMostrarConfirmarSenha((visible) => !visible)}
                            disabled={estaRegistando}
                        >
                            <i className={`bi ${mostrarConfirmarSenha ? 'bi-eye-slash' : 'bi-eye'}`} aria-hidden="true"></i>
                        </button>
                     </div>
                        
                        <button className="btn btn-primary w-100 py-2" type="submit" disabled={estaRegistando}>{estaRegistando ? 'A criar conta...' : 'Criar Conta'}</button>

{/* Exibe a mensagem de feedback */}
                    {mensagem.length > 0 && (
                        <div className={`alert ${tipoMensagem} mt-3`} role="alert">
                            {mensagem}
                        </div>
                    )}
                    {codigoRecuperacao && (
                        <div className="alert alert-warning mt-3" role="alert">
                            <strong>Código de recuperação:</strong>
                            <code className="d-block user-select-all mt-2">{codigoRecuperacao}</code>
                        </div>
                    )}

                        {/*//Operador Ternário: sucesso ==1 ? 'faça iiso' : 'faça aquilo'
                        mensagem.length > 0 ? <div className="alert alert-danger mt-3" role="alert">{mensagem}</div> : null*/}

                        <div className='login-link mt-5'>
                            <Link to="/app" className="">Efetuar Login </Link>
                        </div>

                         <p className="mt-5 mb-3 text-body-secondary"/* _msttexthash="1359306" _msthash="13"*/>© Desenvolvido por Gelson Mandavela-2025</p>
            </form>        
        </div>
    </section>
    );
}                
