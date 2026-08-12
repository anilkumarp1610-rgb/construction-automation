const express = require('express');
const cors = require('cors');
require('dotenv').config();

const authRouter = require('./src/routes/auth');
const usersRouter = require('./src/routes/users');
const projectsRouter = require('./src/routes/projects');
const referenceDataRouter = require('./src/routes/referenceData');
const specificationsRouter = require('./src/routes/specifications');
const rateAnalysisRouter = require('./src/routes/rateAnalysis');
const { requireAuth } = require('./src/middleware/auth');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter); // admin-only, enforced inside the router
app.use('/api/projects', requireAuth, projectsRouter);
app.use('/api/reference', requireAuth, referenceDataRouter);
app.use('/api/specifications', requireAuth, specificationsRouter);
app.use('/api/rate-analysis', requireAuth, rateAnalysisRouter);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

const port = process.env.PORT || 4000;
app.listen(port, () => {
  console.log(`Backend listening on ${port}`);
  console.log('Run backend/db/create_database.sql against your SQL Server instance before using the API.');
});
