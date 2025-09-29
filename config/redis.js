const redis = require('redis');
const logger = require('../utils/logger');

let client;

const connectRedis = async () => {
    try {
        client = redis.createClient({
            host: process.env.REDIS_HOST || 'localhost',
            port: process.env.REDIS_PORT || 6379,
            password: process.env.REDIS_PASSWORD || null,
        });

        await client.connect();
        console.log('Connected to Redis');
        logger.info('Connected to Redis');
    } catch (error) {
        console.error('Redis connection error:', error);
        logger.error('Redis connection error:', error);
    }
};

const getClient = () => client;

module.exports = { connectRedis, getClient };