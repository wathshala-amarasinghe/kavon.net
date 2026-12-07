import express, { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { 
    getCampaigns,
    getCampaignBanner,
    getAllCampaigns,
    createCampaign, 
    updateCampaign, 
    deleteCampaign 
} from '../controllers/campaignController';
import { protect, admin } from '../middleware/authMiddleware';

const router = express.Router();
const bannerSignatures = new Map<string, (data: Buffer) => boolean>([
    ['image/jpeg', (data) => data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))],
    ['image/png', (data) => data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
    ['image/gif', (data) => ['GIF87a', 'GIF89a'].includes(data.toString('ascii', 0, 6))],
    ['image/webp', (data) => data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP'],
]);
const bannerTypeError = 'Choose a JPG, PNG, WebP or GIF image';
const uploadBanner = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 4 * 1024 * 1024, files: 1, fields: 1, fieldSize: 64 * 1024 },
    fileFilter: (_req, file, callback) => {
        if (bannerSignatures.has(file.mimetype)) callback(null, true);
        else callback(new Error(bannerTypeError));
    },
}).single('banner');

const receiveBanner = (req: Request, res: Response, next: NextFunction) => {
    uploadBanner(req, res, (error: unknown) => {
        if (error) {
            if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
                res.status(413).json({ message: 'Campaign banner must be 4 MB or smaller' });
            } else {
                res.status(400).json({ message: error instanceof Error ? error.message : 'Invalid campaign upload' });
            }
            return;
        }
        if (req.file && !bannerSignatures.get(req.file.mimetype)?.(req.file.buffer)) {
            res.status(400).json({ message: bannerTypeError });
            return;
        }
        next();
    });
};

router.get('/admin', protect, admin, getAllCampaigns);
router.get('/', getCampaigns);
router.get('/:id/banner', getCampaignBanner);
router.post('/', protect, admin, receiveBanner, createCampaign);
router.put('/:id', protect, admin, receiveBanner, updateCampaign);
router.delete('/:id', protect, admin, deleteCampaign);

export default router;
