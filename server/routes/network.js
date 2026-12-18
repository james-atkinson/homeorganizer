import { Router } from 'express';

export function createNetworkRoutes({ monitor }) {
  const router = Router();
  router.get('/network-status', (req, res) => {
    res.json(monitor.getStatus());
  });
  return router;
}
