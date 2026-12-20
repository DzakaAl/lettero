// PM2 process file. Run from the app directory: pm2 start deploy/pm2/ecosystem.config.cjs
// LETTERO_PM2_NAME overrides the process name (default "lettero").
const path = require('node:path');
const root = path.resolve(__dirname, '../..');

module.exports = {
	apps: [
		{
			name: process.env.LETTERO_PM2_NAME || 'lettero',
			cwd: root,
			script: 'build/index.js',
			// PM2 does not read .env itself; Node does.
			node_args: `--env-file=${path.join(root, '.env')}`,
			max_memory_restart: '200M',
			env: { NODE_ENV: 'production' }
		}
	]
};
