import { createHash } from 'node:crypto';
import { Request, Response } from 'express';
import { AuthRequest } from '../middleware/authMiddleware';
import Campaign, { ICampaign } from '../models/Campaign';
import Product from '../models/Product';
import mongoose from 'mongoose';

const normalizeCampaign = async (body: any) => {
    const startDate = new Date(body.startDate);
    const endDate = new Date(body.endDate);
    const products = Array.isArray(body.products)
        ? [...new Set(body.products.map((id: any) => String(id)))]
        : [];

    if (!String(body.name || '').trim()) throw new Error('Campaign name is required');
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
        throw new Error('Campaign end date must be later than its start date');
    }
    if (products.length === 0 || products.some((id) => !mongoose.isValidObjectId(id))) {
        throw new Error('Select at least one valid product');
    }

    const productCount = await Product.countDocuments({ _id: { $in: products } });
    if (productCount !== products.length) throw new Error('One or more selected products no longer exist');

    return {
        name: String(body.name).trim(),
        description: String(body.description || '').trim(),
        startDate,
        endDate,
        status: ['Scheduled', 'Active', 'Completed'].includes(body.status) ? body.status : 'Scheduled',
        products,
    };
};

const readCampaignBody = (req: Request) => {
    const body = req.is('multipart/form-data') ? JSON.parse(req.body.data) : req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Campaign details are required');
    return body;
};

const applyCampaignBanner = (campaign: ICampaign, file: Express.Multer.File | undefined, legacyUrl: unknown) => {
    if (file) {
        const version = createHash('sha256').update(file.buffer).digest('hex').slice(0, 16);
        campaign.bannerData = file.buffer;
        campaign.bannerContentType = file.mimetype;
        campaign.bannerImage = `/api/campaigns/${campaign._id}/banner?v=${version}`;
    } else if (typeof legacyUrl === 'string' && legacyUrl.trim() !== campaign.bannerImage) {
        campaign.bannerImage = legacyUrl.trim();
        campaign.bannerData = undefined;
        campaign.bannerContentType = undefined;
    }
};

export const getCampaignBanner = async (req: Request, res: Response) => {
    try {
        const campaign = mongoose.isValidObjectId(req.params.id)
            ? await Campaign.findById(req.params.id).select('+bannerData +bannerContentType')
            : null;
        if (!campaign?.bannerData || !campaign.bannerContentType) {
            res.status(404).json({ message: 'Campaign banner not found' });
            return;
        }
        res.set('Cache-Control', 'no-cache');
        res.type(campaign.bannerContentType).send(campaign.bannerData);
    } catch {
        res.status(500).json({ message: 'Campaign banner could not be loaded' });
    }
};

export const getCampaigns = async (req: Request, res: Response) => {
    try {
        const now = new Date();
        const campaigns = await Campaign.find({
            status: 'Active',
            startDate: { $lte: now },
            endDate: { $gte: now },
        })
            .populate('products')
            .sort({ createdAt: -1 });
        res.json(campaigns);
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};

export const getAllCampaigns = async (_req: AuthRequest, res: Response) => {
    try {
        const campaigns = await Campaign.find({})
            .populate('products')
            .sort({ createdAt: -1 });
        res.json(campaigns);
    } catch {
        res.status(500).json({ message: 'Campaign retrieval failed' });
    }
};

export const createCampaign = async (req: AuthRequest, res: Response) => {
    try {
        const body = readCampaignBody(req);
        const campaign = new Campaign(await normalizeCampaign(body));
        applyCampaignBanner(campaign, req.file, body.bannerImage);
        const createdCampaign = await campaign.save();
        res.status(201).json(createdCampaign);
    } catch (error: any) {
        res.status(400).json({ message: error.message });
    }
};

export const updateCampaign = async (req: AuthRequest, res: Response) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({ message: 'Invalid campaign ID' });
        }
        const campaign = await Campaign.findById(req.params.id);
        if (campaign) {
            const body = readCampaignBody(req);
            Object.assign(campaign, await normalizeCampaign(body));
            applyCampaignBanner(campaign, req.file, body.bannerImage);
            const updatedCampaign = await campaign.save();
            res.json(updatedCampaign);
        } else {
            res.status(404).json({ message: 'Campaign not found' });
        }
    } catch (error: any) {
        res.status(400).json({ message: error.message });
    }
};

export const deleteCampaign = async (req: AuthRequest, res: Response) => {
    try {
        if (!mongoose.isValidObjectId(req.params.id)) {
            return res.status(400).json({ message: 'Invalid campaign ID' });
        }
        const campaign = await Campaign.findById(req.params.id);
        if (campaign) {
            await campaign.deleteOne();
            res.json({ message: 'Campaign removed' });
        } else {
            res.status(404).json({ message: 'Campaign not found' });
        }
    } catch (error: any) {
        res.status(500).json({ message: error.message });
    }
};
