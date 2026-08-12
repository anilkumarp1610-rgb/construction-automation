const BASE = '/api';

async function request(path, options = {}) {
  const token = localStorage.getItem('specrate_token');
  const res = await fetch(`${BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...options
  });
  if (res.status === 401) {
    localStorage.removeItem('specrate_token');
    localStorage.removeItem('specrate_user');
    if (!location.pathname.startsWith('/login')) location.href = '/login';
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed: ${res.status}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

function crud(path) {
  return {
    list: () => request(path),
    create: (data) => request(path, { method: 'POST', body: JSON.stringify(data) }),
    update: (id, data) => request(`${path}/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    remove: (id) => request(`${path}/${id}`, { method: 'DELETE' })
  };
}

export const api = {
  auth: {
    login: (data) => request('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
    me: () => request('/auth/me')
  },
  users: {
    list: () => request('/users'),
    get: (id) => request(`/users/${id}`),
    create: (data) => request('/users', { method: 'POST', body: JSON.stringify(data) }),
    update: (id, data) => request(`/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    remove: (id) => request(`/users/${id}`, { method: 'DELETE' })
  },
  projects: {
    list: () => request('/projects'),
    get: (id) => request(`/projects/${id}`),
    create: (data) => request('/projects', { method: 'POST', body: JSON.stringify(data) }),
    update: (id, data) => request(`/projects/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
    remove: (id) => request(`/projects/${id}`, { method: 'DELETE' }),
    setStatus: (id, status) => request(`/projects/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) }),
    history: (id) => request(`/projects/${id}/history`)
  },
  reference: {
    sources: () => request('/reference/sources'),
    createSource: (data) => request('/reference/sources', { method: 'POST', body: JSON.stringify(data) }),
    sor: {
      list: (params = {}) => request(`/reference/sor?${new URLSearchParams(params)}`),
      create: (data) => request('/reference/sor', { method: 'POST', body: JSON.stringify(data) }),
      update: (id, data) => request(`/reference/sor/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
      remove: (id) => request(`/reference/sor/${id}`, { method: 'DELETE' })
    },
    materials: crud('/reference/materials'),
    labour: crud('/reference/labour'),
    equipment: crud('/reference/equipment'),
    floorLift: crud('/reference/floor-lift'),
    transportBands: crud('/reference/transport-bands'),
    areaPremiums: crud('/reference/area-premiums')
  },
  specifications: {
    list: (projectId) => request(`/specifications/${projectId}`),
    generate: (data) => request('/specifications/generate', { method: 'POST', body: JSON.stringify(data) }),
    update: (id, data) => request(`/specifications/${id}`, { method: 'PUT', body: JSON.stringify(data) })
  },
  rateAnalysis: {
    list: (projectId) => request(`/rate-analysis/${projectId}`),
    calculate: (data) => request('/rate-analysis/calculate', { method: 'POST', body: JSON.stringify(data) })
  }
};
