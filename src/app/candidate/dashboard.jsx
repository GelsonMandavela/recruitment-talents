import { useCallback, useEffect, useState } from 'react';
import Main_Menu from '../components/main_menu/main_menu';
import {
  candidatarVaga,
  guardarPerfilCandidato,
  guardarVaga,
  obterDashboardCandidato,
  removerVagaGuardada,
} from '../dados/candidateService';
import { utilizadorAtual } from '../dados/authService';

const emptyProfile = {
  nome: '',
  telefone: '',
  localizacao: '',
  areaProfissional: '',
  resumo: '',
};

const applicationStatus = {
  em_analise: 'Em análise',
  entrevista: 'Entrevista',
  rejeitado: 'Rejeitado',
  contratado: 'Contratado',
};

function fileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler o currículo selecionado.'));
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('O conteúdo do currículo é inválido.'));
        return;
      }
      resolve(reader.result.split(',')[1]);
    };
    reader.readAsDataURL(file);
  });
}

export default function CandidateDashboard() {
  const [user, setUser] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [profile, setProfile] = useState(emptyProfile);
  const [resume, setResume] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [busyJob, setBusyJob] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadDashboard = useCallback(async () => {
    const [currentUser, currentDashboard] = await Promise.all([
      utilizadorAtual(),
      obterDashboardCandidato(),
    ]);
    setUser(currentUser);
    setDashboard(currentDashboard);
    setProfile(currentDashboard.perfil || emptyProfile);
  }, []);

  useEffect(() => {
    let active = true;
    loadDashboard()
      .catch((requestError) => {
        console.error('Erro ao carregar a área do candidato:', requestError);
        if (active) setError(requestError.message || 'Não foi possível carregar o seu perfil.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadDashboard]);

  const handleProfileSubmit = async (event) => {
    event.preventDefault();
    setSavingProfile(true);
    setError('');
    setMessage('');
    try {
      const payload = { ...profile };
      if (resume) {
        if (resume.size > 5 * 1024 * 1024) {
          throw new Error('O currículo deve ter no máximo 5 MB.');
        }
        payload.curriculo = {
          nome: resume.name,
          tipo: resume.type,
          dados: await fileAsBase64(resume),
        };
      }
      const savedProfile = await guardarPerfilCandidato(payload);
      setProfile(savedProfile);
      setResume(null);
      await loadDashboard();
      setMessage('Perfil profissional atualizado.');
    } catch (requestError) {
      console.error('Erro ao guardar o perfil profissional:', requestError);
      setError(requestError.message || 'Não foi possível guardar o perfil.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleJobAction = async (job, action) => {
    const actionId = `${action}-${job.id}`;
    setBusyJob(actionId);
    setError('');
    setMessage('');
    try {
      if (action === 'apply') {
        await candidatarVaga(job.id);
        setMessage(`Candidatura enviada para "${job.titulo}".`);
      } else if (job.guardada) {
        await removerVagaGuardada(job.id);
        setMessage('Vaga removida das guardadas.');
      } else {
        await guardarVaga(job.id);
        setMessage('Vaga guardada no seu perfil.');
      }
      await loadDashboard();
    } catch (requestError) {
      console.error('Erro ao atualizar a candidatura ou vaga guardada:', requestError);
      setError(requestError.message || 'Não foi possível concluir a operação.');
    } finally {
      setBusyJob('');
    }
  };

  if (loading) {
    return <p className="container mt-5" role="status">A carregar a sua área...</p>;
  }

  const applications = dashboard?.candidaturas || [];
  const savedJobs = dashboard?.vagasGuardadas || [];
  const activeApplications = applications.filter((application) =>
    ['em_analise', 'entrevista'].includes(application.estado),
  ).length;

  return (
    <div className="app-records-page">
      <Main_Menu />
      <main className="container app-records-card candidate-dashboard">
        <header className="mb-4">
          <p className="text-uppercase text-muted small mb-1">Área do candidato</p>
          <h1 className="mb-2">Olá{profile.nome ? `, ${profile.nome}` : ''}.</h1>
          <p className="text-muted mb-0">{user?.email}</p>
        </header>

        {error && <p className="alert alert-danger" role="alert">{error}</p>}
        {message && <p className="alert alert-success" role="status">{message}</p>}

        <div className="row g-3 mb-5">
          <div className="col-md-4">
            <section className="card h-100"><div className="card-body">
              <h2 className="h6 text-muted">Candidaturas ativas</h2>
              <p className="display-6 mb-0">{activeApplications}</p>
            </div></section>
          </div>
          <div className="col-md-4">
            <section className="card h-100"><div className="card-body">
              <h2 className="h6 text-muted">Vagas guardadas</h2>
              <p className="display-6 mb-0">{savedJobs.length}</p>
            </div></section>
          </div>
          <div className="col-md-4">
            <section className="card h-100"><div className="card-body">
              <h2 className="h6 text-muted">Perfil profissional</h2>
              <p className="h4 mb-0">{dashboard?.perfil ? 'Preenchido' : 'Por preencher'}</p>
            </div></section>
          </div>
        </div>

        <section className="mb-5" aria-labelledby="applications-heading">
          <h2 className="h4 mb-3" id="applications-heading">As minhas candidaturas</h2>
          {applications.length === 0 ? (
            <p className="text-muted">Ainda não se candidatou a nenhuma vaga.</p>
          ) : (
            <div className="table-responsive">
              <table className="table align-middle">
                <thead><tr>
                  <th scope="col">Vaga</th>
                  <th scope="col">Empresa</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Candidatura</th>
                </tr></thead>
                <tbody>
                  {applications.map((application) => (
                    <tr key={application.vagaId}>
                      <th scope="row">{application.titulo}</th>
                      <td>{application.empresa}</td>
                      <td>{applicationStatus[application.estado] || application.estado}</td>
                      <td>{new Date(application.criadaEm).toLocaleDateString('pt-PT')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="mb-5" aria-labelledby="saved-jobs-heading">
          <h2 className="h4 mb-3" id="saved-jobs-heading">Vagas guardadas</h2>
          {savedJobs.length === 0 ? (
            <p className="text-muted">Ainda não guardou nenhuma vaga.</p>
          ) : (
            <ul className="list-group">
              {savedJobs.map((job) => (
                <li className="list-group-item d-flex justify-content-between align-items-center gap-3" key={job.id}>
                  <div>
                    <strong>{job.titulo}</strong>
                    <div className="text-muted small">{job.empresa} · {job.localizacao}</div>
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <span className={`badge ${job.status === 'aberta' ? 'text-bg-success' : 'text-bg-secondary'}`}>
                      {job.status === 'aberta' ? 'Aberta' : 'Fechada'}
                    </span>
                    <button
                      className="btn btn-sm btn-outline-secondary"
                      type="button"
                      disabled={Boolean(busyJob)}
                      onClick={() => handleJobAction({ ...job, guardada: true }, 'save')}
                    >
                      Remover
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mb-5" aria-labelledby="available-jobs-heading">
          <h2 className="h4 mb-3" id="available-jobs-heading">Vagas disponíveis</h2>
          {(dashboard?.vagasDisponiveis || []).length === 0 ? (
            <p className="text-muted">Não há vagas abertas neste momento.</p>
          ) : (
            <div className="row g-3">
              {dashboard.vagasDisponiveis.map((job) => (
                <div className="col-lg-6" key={job.id}>
                  <article className="card h-100">
                    <div className="card-body">
                      <h3 className="h5">{job.titulo}</h3>
                      <p className="text-muted">{job.empresa} · {job.localizacao} · {job.tipo}</p>
                      {job.descricao && <p>{job.descricao}</p>}
                      <div className="d-flex flex-wrap gap-2">
                        <button
                          className="btn btn-primary"
                          type="button"
                          disabled={job.candidatura || !dashboard.perfil || Boolean(busyJob)}
                          onClick={() => handleJobAction(job, 'apply')}
                        >
                          {job.candidatura ? 'Candidatura enviada' : 'Candidatar-me'}
                        </button>
                        <button
                          className="btn btn-outline-secondary"
                          type="button"
                          disabled={Boolean(busyJob)}
                          onClick={() => handleJobAction(job, 'save')}
                        >
                          {job.guardada ? 'Remover dos guardados' : 'Guardar vaga'}
                        </button>
                      </div>
                      {!dashboard.perfil && (
                        <p className="small text-muted mt-2 mb-0">Preencha o perfil profissional para se candidatar.</p>
                      )}
                    </div>
                  </article>
                </div>
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="profile-heading">
          <h2 className="h4 mb-2" id="profile-heading">Perfil profissional</h2>
          <p className="text-muted">Preencha os campos essenciais e anexe o currículo para se candidatar.</p>
          <form className="row g-3" onSubmit={handleProfileSubmit}>
            <div className="col-md-6">
              <label className="form-label" htmlFor="candidate-name">Nome completo *</label>
              <input
                className="form-control"
                id="candidate-name"
                maxLength="120"
                required
                value={profile.nome}
                onChange={(event) => setProfile({ ...profile, nome: event.target.value })}
              />
            </div>
            <div className="col-md-6">
              <label className="form-label" htmlFor="candidate-phone">Telefone *</label>
              <input
                className="form-control"
                id="candidate-phone"
                maxLength="40"
                required
                value={profile.telefone}
                onChange={(event) => setProfile({ ...profile, telefone: event.target.value })}
              />
            </div>
            <div className="col-md-6">
              <label className="form-label" htmlFor="candidate-location">Localização *</label>
              <input
                className="form-control"
                id="candidate-location"
                maxLength="120"
                required
                value={profile.localizacao}
                onChange={(event) => setProfile({ ...profile, localizacao: event.target.value })}
              />
            </div>
            <div className="col-md-6">
              <label className="form-label" htmlFor="candidate-area">Área profissional *</label>
              <input
                className="form-control"
                id="candidate-area"
                maxLength="100"
                required
                value={profile.areaProfissional}
                onChange={(event) => setProfile({ ...profile, areaProfissional: event.target.value })}
              />
            </div>
            <div className="col-12">
              <label className="form-label" htmlFor="candidate-summary">Resumo profissional (opcional)</label>
              <textarea
                className="form-control"
                id="candidate-summary"
                maxLength="600"
                rows="3"
                value={profile.resumo}
                onChange={(event) => setProfile({ ...profile, resumo: event.target.value })}
              />
            </div>
            <div className="col-12">
              <label className="form-label" htmlFor="candidate-resume">Currículo (PDF, DOC ou DOCX, até 5 MB)</label>
              <input
                className="form-control"
                id="candidate-resume"
                type="file"
                accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                onChange={(event) => setResume(event.target.files?.[0] || null)}
              />
              {resume && <p className="form-text">Novo ficheiro: {resume.name}</p>}
              {!resume && profile.curriculoNome && (
                <p className="form-text">
                  Currículo atual:{' '}
                  <a href="/api/candidato/perfil/curriculo">{profile.curriculoNome}</a>
                </p>
              )}
            </div>
            <div className="col-12">
              <button className="btn btn-primary" type="submit" disabled={savingProfile}>
                {savingProfile ? 'A guardar...' : 'Guardar perfil'}
              </button>
            </div>
          </form>
        </section>
      </main>
    </div>
  );
}
