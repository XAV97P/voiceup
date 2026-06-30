import { Router, type IRouter } from "express";
import healthRouter from "./health";
import voiceupRouter from "./voiceup";

const router: IRouter = Router();

router.use(healthRouter);
router.use(voiceupRouter);

export default router;
