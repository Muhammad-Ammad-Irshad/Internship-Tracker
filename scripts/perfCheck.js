require('dotenv').config({ quiet: true });

const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const net = require('net');
const { performance } = require('perf_hooks');
const { Sequelize } = require('sequelize');
const configurations = require('../src/config/config');
const {
  assertSafeDatabaseConnection,
  assertSafeDatabaseName
} = require('../src/utils/databaseSafety');

const databaseName = process.env.DB_NAME_PERF || 'internship_perf';
const protectedDatabases = [
  process.env.DB_NAME,
  process.env.DB_NAME_TEST || 'internship_test'
].filter(Boolean);
const rounds = 20;

function assertSafeDatabaseTarget() {
  assertSafeDatabaseName(databaseName, 'performance check');
  if (!databaseName || protectedDatabases.includes(databaseName)) {
    throw new Error(
      'Refusing to benchmark: DB_NAME_PERF must differ from the development and test databases.'
    );
  }
}

async function verifyDatabaseTarget() {
  const sequelize = new Sequelize(configurations.performance);
  try {
    const connectedDatabase = await assertSafeDatabaseConnection(
      sequelize,
      'performance check'
    );
    if (protectedDatabases.includes(connectedDatabase)) {
      throw new Error('Connected database matches a protected development or test database.');
    }
  } finally {
    await sequelize.close();
  }
}

async function getAvailablePort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', resolve);
  });
  const { port } = probe.address();
  await new Promise((resolve, reject) => {
    probe.close((error) => (error ? reject(error) : resolve()));
  });
  return port;
}

async function waitForServer(child, url) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Application exited before becoming ready (code ${child.exitCode}).`);
    }
    try {
      const response = await fetch(url, { redirect: 'manual' });
      if (response.status < 500) {
        return;
      }
    } catch (error) {
      if (Date.now() >= deadline) {
        throw error;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('Application did not become ready within 20 seconds.');
}

async function login(baseUrl, email, password) {
  const response = await fetch(`${baseUrl}/login`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ email, password }).toString()
  });
  const cookieHeaders = typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : [response.headers.get('set-cookie')].filter(Boolean);
  const sessionCookie = cookieHeaders
    .map((header) => header.split(';', 1)[0])
    .find((header) => header.startsWith('connect.sid='));
  if (response.status < 300 || response.status >= 400 || !sessionCookie) {
    throw new Error(`Login failed for ${email} (HTTP ${response.status}).`);
  }
  return sessionCookie;
}

async function measureEndpoint(baseUrl, cookie, endpoint) {
  const samples = [];
  for (let index = 0; index < rounds; index += 1) {
    const start = performance.now();
    const response = await fetch(`${baseUrl}${endpoint}`, {
      headers: { cookie },
      redirect: 'manual'
    });
    const elapsed = performance.now() - start;
    await response.arrayBuffer();
    if (!response.ok) {
      throw new Error(`${endpoint} returned HTTP ${response.status}.`);
    }
    samples.push(elapsed);
  }
  samples.sort((left, right) => left - right);
  const middle = samples.length / 2;
  return {
    average: samples.reduce((sum, sample) => sum + sample, 0) / samples.length,
    median: (samples[middle - 1] + samples[middle]) / 2,
    p95: samples[Math.ceil(samples.length * 0.95) - 1],
    maximum: samples[samples.length - 1]
  };
}

function formatTable(results) {
  const rows = [
    ['Endpoint', 'Average', 'Median', 'P95', 'Maximum', 'Over 2s?'],
    ...results.map(({ endpoint, ...stats }) => [
      endpoint,
      stats.average.toFixed(2),
      stats.median.toFixed(2),
      stats.p95.toFixed(2),
      stats.maximum.toFixed(2),
      stats.p95 > 2000 ? 'YES' : 'no'
    ])
  ];
  const widths = rows[0].map((_, column) => Math.max(
    ...rows.map((row) => row[column].length)
  ));
  const line = (row) => `| ${row.map((value, column) => value.padEnd(widths[column])).join(' | ')} |`;
  console.log(line(rows[0]));
  console.log(`|-${widths.map((width) => '-'.repeat(width)).join('-|-')}-|`);
  rows.slice(1).forEach((row) => console.log(line(row)));
}

async function stopServer(child) {
  if (child.exitCode !== null) {
    return;
  }
  child.kill('SIGTERM');
  await Promise.race([
    new Promise((resolve) => child.once('exit', resolve)),
    new Promise((resolve) => setTimeout(resolve, 5000))
  ]);
  if (child.exitCode === null) {
    child.kill('SIGKILL');
  }
}

async function runPerformanceCheck() {
  assertSafeDatabaseTarget();
  await verifyDatabaseTarget();
  const port = await getAvailablePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'server.js')], {
    cwd: path.join(__dirname, '..'),
    env: {
      ...process.env,
      NODE_ENV: 'performance',
      DB_NAME_PERF: databaseName,
      PORT: String(port),
      SESSION_SECRET: 'performance-check-only-session-secret'
    },
    stdio: ['ignore', 'ignore', 'pipe']
  });
  let startupOutput = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    startupOutput += chunk;
  });

  try {
    await waitForServer(child, baseUrl);
    const studentCookie = await login(
      baseUrl,
      'perf-student-001@performance.example.edu',
      'PerfStudent@123'
    );
    const employerCookie = await login(
      baseUrl,
      'perf-employer-01@performance.example.edu',
      'PerfEmployer@123'
    );
    const officerCookie = await login(
      baseUrl,
      'perf-officer@performance.example.edu',
      'PerfOfficer@123'
    );

    const endpoints = [
      { endpoint: '/student/internships', cookie: studentCookie },
      {
        endpoint: '/student/internships/search?q=Software&location=Remote&skill=JavaScript',
        cookie: studentCookie
      },
      { endpoint: '/student/applications', cookie: studentCookie },
      { endpoint: '/student/dashboard', cookie: studentCookie },
      { endpoint: '/employer/dashboard', cookie: employerCookie },
      { endpoint: '/employer/postings/1/applicants', cookie: employerCookie },
      { endpoint: '/officer/dashboard', cookie: officerCookie },
      { endpoint: '/officer/reports/data', cookie: officerCookie },
      { endpoint: '/officer/users', cookie: officerCookie }
    ];
    const results = [];
    for (const item of endpoints) {
      results.push({
        endpoint: item.endpoint,
        ...(await measureEndpoint(baseUrl, item.cookie, item.endpoint))
      });
    }

    console.log(`Performance database: ${databaseName}; requests per endpoint: ${rounds}`);
    console.log(
      'Dataset: 20 employers/companies, 300 approved internships, 300 students, '
        + '3,000 applications and 3,000 status-history rows.'
    );
    console.log(
      `Machine: ${os.platform()} ${os.arch()}, Node ${process.version}, `
        + `${os.cpus()[0].model}, ${Math.round(os.totalmem() / (1024 ** 3))} GiB RAM`
    );
    formatTable(results);
  } catch (error) {
    if (startupOutput.trim()) {
      console.error(`Application startup output:\n${startupOutput.trim()}`);
    }
    throw error;
  } finally {
    await stopServer(child);
  }
}

runPerformanceCheck().catch((error) => {
  console.error(`Performance check failed: ${error.message}`);
  process.exitCode = 1;
});
