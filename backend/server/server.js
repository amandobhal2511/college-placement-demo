import app from '../app.js';
import { startRecruitmentWorker } from '../jobs/recruitmentWorker.js';
import { validateProduction } from '../services/universityPolicy.js';

validateProduction();
if (process.env.DEMO_MODE !== 'true' && !process.env.VERCEL) {
    await import('../jobs/cleanupJobs.js');
    startRecruitmentWorker();
}

const PORT = process.env.PORT ?? 8000;

app.listen(PORT , ()=>{
    console.log(`The Express App is listening to PORT ${PORT}`);
});
