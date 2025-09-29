const { getClient } = require('../config/redis');
const logger = require('./logger');

const setCache = async (key, data, expiration = 3600) => {
    try {
        const client = getClient();
        if (client && client.isOpen) {
            await client.setEx(key, expiration, JSON.stringify(data));
        }
    } catch (error) {
        logger.error('Cache set error:', error);
    }
};

const getCache = async (key) => {
    try {
        const client = getClient();
        if (client && client.isOpen) {
            const cached = await client.get(key);
            return cached ? JSON.parse(cached) : null;
        }
        return null;
    } catch (error) {
        logger.error('Cache get error:', error);
        return null;
    }
};

const deleteCache = async (key) => {
    try {
        const client = getClient();
        if (client && client.isOpen) {
            await client.del(key);
        }
    } catch (error) {
        logger.error('Cache delete error:', error);
    }
};

const deleteCachePattern = async (pattern) => {
    try {
        const client = getClient();
        if (client && client.isOpen) {
            const keys = await client.keys(pattern);
            if (keys.length > 0) {
                await client.del(keys);
            }
        }
    } catch (error) {
        logger.error('Cache pattern delete error:', error);
    }
};

module.exports = { setCache, getCache, deleteCache, deleteCachePattern };