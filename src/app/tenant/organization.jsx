import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Main_Menu from '../components/main_menu/main_menu';
import {
  adicionarMembroOrganizacao,
  criarOrganizacao,
  listarMembrosOrganizacao,
  utilizadorAtual,
} from '../dados/authService';

const roleLabels = {
  tenant_admin: 'Administrador da organização',
  hr_manager: 'Gestor de RH',
  recruiter: 'Recrutador',
};

export default function OrganizationSettings() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [members, setMembers] = useState([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('recruiter');
  const [organizationName, setOrganizationName] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingMember, setSavingMember] = useState(false);
  const [savingOrganization, setSavingOrganization] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    async function loadOrganization() {
      try {
        const currentUser = await utilizadorAtual();
        if (!active) return;
        setUser(currentUser);
        if (currentUser.tenantRole !== 'tenant_admin') return;
        setMembers(await listarMembrosOrganizacao());
      } catch (requestError) {
        if (!active) return;
        console.error('Erro ao carregar a organização:', requestError);
        setError(requestError.message || 'Não foi possível carregar a organização.');
      } finally {
        if (active) setLoading(false);
      }
    }

    loadOrganization();
    return () => {
      active = false;
    };
  }, []);

  const handleCreateOrganization = async (event) => {
    event.preventDefault();
    setSavingOrganization(true);
    setError('');
    setMessage('');
    try {
      await criarOrganizacao(organizationName);
      navigate('/app/dashboard', { replace: true });
    } catch (requestError) {
      console.error('Erro ao criar organização:', requestError);
      setError(requestError.message || 'Não foi possível criar a organização.');
    } finally {
      setSavingOrganization(false);
    }
  };

  const handleAddMember = async (event) => {
    event.preventDefault();
    setSavingMember(true);
    setError('');
    setMessage('');
    try {
      const member = await adicionarMembroOrganizacao(email, role);
      setMembers((current) => [...current, { ...member, criadoEm: new Date().toISOString() }]);
      setEmail('');
      setMessage('Membro adicionado à organização.');
    } catch (requestError) {
      console.error('Erro ao adicionar membro:', requestError);
      setError(requestError.message || 'Não foi possível adicionar o membro.');
    } finally {
      setSavingMember(false);
    }
  };

  if (loading) {
    return <p className="container mt-5" role="status">A carregar organização...</p>;
  }

  return (
    <div className="app-records-page">
      <Main_Menu />
      <main className="container app-records-card">
        <h1 className="mb-2">Organização</h1>
        {user?.tenantRole !== 'tenant_admin' ? (
          <p className="alert alert-danger" role="alert">
            Apenas administradores podem gerir membros ou criar organizações.
          </p>
        ) : (
          <>
            <p className="text-muted">
              Espaço ativo: <strong>{user.tenants.find((tenant) => tenant.id === user.tenantId)?.name}</strong>
            </p>
            {error && <p className="alert alert-danger" role="alert">{error}</p>}
            {message && <p className="alert alert-success" role="status">{message}</p>}

            <section className="mb-5">
              <h2 className="h4">Criar outro espaço de trabalho</h2>
              <p className="text-muted">
                A sua conta será administradora do novo espaço e ficará ativa nele.
              </p>
              <form className="row g-3" onSubmit={handleCreateOrganization}>
                <div className="col-md-8">
                  <label className="form-label" htmlFor="organization-name">Nome da organização</label>
                  <input
                    className="form-control"
                    id="organization-name"
                    maxLength="120"
                    required
                    minLength="2"
                    value={organizationName}
                    onChange={(event) => setOrganizationName(event.target.value)}
                  />
                </div>
                <div className="col-md-4 d-flex align-items-end">
                  <button className="btn btn-primary" type="submit" disabled={savingOrganization}>
                    {savingOrganization ? 'A criar...' : 'Criar organização'}
                  </button>
                </div>
              </form>
            </section>

            <section className="mb-5">
              <h2 className="h4">Adicionar membro</h2>
              <p className="text-muted">
                A pessoa precisa criar primeiro uma conta no Talents Connection.
              </p>
              <form className="row g-3" onSubmit={handleAddMember}>
                <div className="col-md-5">
                  <label className="form-label" htmlFor="member-email">E-mail da conta</label>
                  <input
                    className="form-control"
                    id="member-email"
                    type="email"
                    required
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </div>
                <div className="col-md-4">
                  <label className="form-label" htmlFor="member-role">Perfil</label>
                  <select
                    className="form-select"
                    id="member-role"
                    value={role}
                    onChange={(event) => setRole(event.target.value)}
                  >
                    <option value="recruiter">Recrutador</option>
                    <option value="hr_manager">Gestor de RH</option>
                    <option value="tenant_admin">Administrador da organização</option>
                  </select>
                </div>
                <div className="col-md-3 d-flex align-items-end">
                  <button className="btn btn-primary" type="submit" disabled={savingMember}>
                    {savingMember ? 'A adicionar...' : 'Adicionar membro'}
                  </button>
                </div>
              </form>
            </section>

            <section>
              <h2 className="h4">Membros deste espaço</h2>
              {members.length === 0 ? (
                <p>Ainda não existem membros nesta organização.</p>
              ) : (
                <div className="table-responsive">
                  <table className="table align-middle">
                    <thead>
                      <tr><th scope="col">E-mail</th><th scope="col">Perfil</th></tr>
                    </thead>
                    <tbody>
                      {members.map((member) => (
                        <tr key={member.id}>
                          <td>{member.email}</td>
                          <td>{roleLabels[member.role] || member.role}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
