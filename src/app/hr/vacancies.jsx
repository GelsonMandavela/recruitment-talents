import { useCallback, useEffect, useState } from 'react';
import Main_Menu from '../components/main_menu/main_menu';
import { utilizadorAtual } from '../dados/authService';
import { atualizarEstadoVaga, listarVagasRH, publicarVaga } from '../dados/vagaService';

const initialForm = {
  titulo: '',
  empresa: '',
  localizacao: '',
  tipo: 'Tempo inteiro',
  categoria: '',
  descricao: '',
};

export default function GestaoVagas() {
  const [access, setAccess] = useState('loading');
  const [form, setForm] = useState(initialForm);
  const [jobs, setJobs] = useState([]);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const loadJobs = useCallback(async () => {
    setLoadingJobs(true);
    setError('');
    try {
      setJobs(await listarVagasRH());
    } catch (requestError) {
      console.error('Erro ao carregar vagas da empresa:', requestError);
      setError(requestError.message || 'Não foi possível carregar as vagas.');
    } finally {
      setLoadingJobs(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    utilizadorAtual()
      .then((user) => {
        if (active) setAccess(user.role === 'rh' ? 'granted' : 'denied');
      })
      .catch((requestError) => {
        if (!active) return;
        console.error('Erro ao verificar permissões de Recursos Humanos:', requestError);
        setError(requestError.message || 'Não foi possível verificar as permissões.');
        setAccess('error');
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (access === 'granted') loadJobs();
  }, [access, loadJobs, refreshKey]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const createdJob = await publicarVaga(form);
      setJobs((currentJobs) => [createdJob, ...currentJobs]);
      setForm(initialForm);
      setMessage('Vaga publicada. Já está disponível no site.');
    } catch (requestError) {
      console.error('Erro ao publicar vaga:', requestError);
      setError(requestError.message || 'Não foi possível publicar a vaga.');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (job) => {
    const status = job.status === 'aberta' ? 'fechada' : 'aberta';
    setSavingId(job.id);
    setError('');
    setMessage('');
    try {
      const updatedJob = await atualizarEstadoVaga(job.id, status);
      setJobs((currentJobs) => currentJobs.map((item) =>
        item.id === updatedJob.id ? updatedJob : item,
      ));
      setMessage(status === 'aberta' ? 'Vaga reaberta no site.' : 'Vaga fechada e removida do site.');
    } catch (requestError) {
      console.error('Erro ao atualizar o estado da vaga:', requestError);
      setError(requestError.message || 'Não foi possível atualizar a vaga.');
    } finally {
      setSavingId(null);
    }
  };

  if (access === 'loading') {
    return <p className="container mt-5" role="status">A verificar permissões...</p>;
  }

  return (
    <div className="app-records-page">
      <Main_Menu />
      <main className="container app-records-card">
        <h1 className="mb-2">Gestão de vagas</h1>
        {access === 'denied' ? (
          <p role="alert">A sua conta não está autorizada para gerir vagas. Contacte a administração.</p>
        ) : access === 'error' ? (
          <p className="alert alert-danger" role="alert">{error}</p>
        ) : (
          <>
            <p className="text-muted">Publique oportunidades para a sua empresa e acompanhe as vagas abertas.</p>
            {error && <p className="alert alert-danger" role="alert">{error}</p>}
            {message && <p className="alert alert-success" role="status">{message}</p>}

            <form className="row g-3 my-3" onSubmit={handleSubmit}>
              <div className="col-md-6">
                <label className="form-label" htmlFor="job-title">Cargo</label>
                <input
                  className="form-control"
                  id="job-title"
                  name="titulo"
                  maxLength="120"
                  required
                  value={form.titulo}
                  onChange={(event) => setForm({ ...form, titulo: event.target.value })}
                />
              </div>
              <div className="col-md-6">
                <label className="form-label" htmlFor="job-company">Empresa</label>
                <input
                  className="form-control"
                  id="job-company"
                  name="empresa"
                  maxLength="160"
                  required
                  value={form.empresa}
                  onChange={(event) => setForm({ ...form, empresa: event.target.value })}
                />
              </div>
              <div className="col-md-4">
                <label className="form-label" htmlFor="job-location">Localização</label>
                <input
                  className="form-control"
                  id="job-location"
                  name="localizacao"
                  maxLength="120"
                  required
                  value={form.localizacao}
                  onChange={(event) => setForm({ ...form, localizacao: event.target.value })}
                />
              </div>
              <div className="col-md-4">
                <label className="form-label" htmlFor="job-type">Tipo de contrato</label>
                <select
                  className="form-control"
                  id="job-type"
                  name="tipo"
                  value={form.tipo}
                  onChange={(event) => setForm({ ...form, tipo: event.target.value })}
                >
                  <option>Tempo inteiro</option>
                  <option>Tempo parcial</option>
                  <option>Temporário</option>
                  <option>Estágio</option>
                  <option>Prestação de serviços</option>
                </select>
              </div>
              <div className="col-md-4">
                <label className="form-label" htmlFor="job-category">Área</label>
                <input
                  className="form-control"
                  id="job-category"
                  name="categoria"
                  maxLength="80"
                  required
                  value={form.categoria}
                  onChange={(event) => setForm({ ...form, categoria: event.target.value })}
                />
              </div>
              <div className="col-12">
                <label className="form-label" htmlFor="job-description">Descrição</label>
                <textarea
                  className="form-control"
                  id="job-description"
                  name="descricao"
                  maxLength="5000"
                  rows="4"
                  value={form.descricao}
                  onChange={(event) => setForm({ ...form, descricao: event.target.value })}
                />
              </div>
              <div className="col-12">
                <button className="btn btn-primary" type="submit" disabled={saving}>
                  {saving ? 'A publicar...' : 'Publicar vaga'}
                </button>
              </div>
            </form>

            <div className="d-flex align-items-center justify-content-between gap-3 mt-5 mb-3">
              <h2 className="h4 mb-0">Vagas da empresa</h2>
              <button
                className="btn btn-outline-info"
                type="button"
                onClick={() => setRefreshKey((key) => key + 1)}
                disabled={loadingJobs}
              >
                Atualizar lista
              </button>
            </div>
            {loadingJobs ? (
              <p role="status">A carregar vagas...</p>
            ) : jobs.length === 0 ? (
              <p>Ainda não publicou vagas.</p>
            ) : (
              <div className="table-responsive">
                <table className="table align-middle">
                  <thead>
                    <tr>
                      <th scope="col">Cargo</th>
                      <th scope="col">Localização</th>
                      <th scope="col">Estado</th>
                      <th scope="col">Publicada em</th>
                      <th scope="col">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jobs.map((job) => (
                      <tr key={job.id}>
                        <th scope="row">{job.titulo}</th>
                        <td>{job.localizacao}</td>
                        <td>{job.status === 'aberta' ? 'Aberta' : 'Fechada'}</td>
                        <td>{new Date(job.criadaEm).toLocaleDateString('pt-PT')}</td>
                        <td>
                          <button
                            className={`btn btn-sm ${job.status === 'aberta' ? 'btn-outline-warning' : 'btn-outline-success'}`}
                            type="button"
                            onClick={() => handleStatusChange(job)}
                            disabled={savingId === job.id}
                          >
                            {savingId === job.id ? 'A atualizar...' : job.status === 'aberta' ? 'Fechar vaga' : 'Reabrir vaga'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
