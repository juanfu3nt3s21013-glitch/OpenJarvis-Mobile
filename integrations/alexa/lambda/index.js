const Alexa = require('ask-sdk-core');

const speak = (text) => ({
  outputSpeech: { type: 'SSML', ssml: `<speak>${String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</speak>` },
  shouldEndSession: false,
});

const LaunchRequestHandler = {
  canHandle(handlerInput) { return Alexa.getRequestType(handlerInput.requestEnvelope) === 'LaunchRequest'; },
  handle(handlerInput) { return handlerInput.responseBuilder.speak('JARVIS online. What can I do for you?').reprompt('What do you need?').getResponse(); },
};

const AskJarvisIntentHandler = {
  canHandle(handlerInput) {
    return Alexa.getRequestType(handlerInput.requestEnvelope) === 'IntentRequest' && Alexa.getIntentName(handlerInput.requestEnvelope) === 'JARVISAskIntent';
  },
  async handle(handlerInput) {
    const query = Alexa.getSlotValue(handlerInput.requestEnvelope, 'query');
    if (!query) return handlerInput.responseBuilder.speak('I did not catch that. Please ask again.').reprompt('What should I help with?').getResponse();
    const base = (process.env.OPENJARVIS_URL || '').replace(/\/$/, '');
    const key = process.env.OPENJARVIS_API_KEY || '';
    if (!base || !key) return handlerInput.responseBuilder.speak('My OpenJARVIS connection is not configured yet.').getResponse();
    try {
      const response = await fetch(`${base}/v1/jarvis/alexa/respond`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({ text: query, user_id: handlerInput.requestEnvelope.context?.System?.user?.userId || null }),
        signal: AbortSignal.timeout(35000),
      });
      if (!response.ok) throw new Error(`OpenJARVIS returned ${response.status}`);
      const data = await response.json();
      const answer = String(data.response || 'I could not prepare an answer.').slice(0, 3500);
      return handlerInput.responseBuilder.speak(answer).reprompt('Anything else?').getResponse();
    } catch (error) {
      console.error('JARVIS request failed', error?.name || 'Error');
      return handlerInput.responseBuilder.speak('I cannot reach OpenJARVIS right now. Please try again in a moment.').getResponse();
    }
  },
};

const HelpIntentHandler = { canHandle(h) { return Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' && Alexa.getIntentName(h.requestEnvelope) === 'AMAZON.HelpIntent'; }, handle(h) { return h.responseBuilder.speak('Say, ask JARVIS, followed by your question.').reprompt('What should I help with?').getResponse(); } };
const StopIntentHandler = { canHandle(h) { return Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' && ['AMAZON.StopIntent', 'AMAZON.CancelIntent'].includes(Alexa.getIntentName(h.requestEnvelope)); }, handle(h) { return h.responseBuilder.speak('Standing by.').withShouldEndSession(true).getResponse(); } };
const FallbackIntentHandler = { canHandle(h) { return Alexa.getRequestType(h.requestEnvelope) === 'IntentRequest' && Alexa.getIntentName(h.requestEnvelope) === 'AMAZON.FallbackIntent'; }, handle(h) { return h.responseBuilder.speak('I did not understand. Try asking JARVIS a question.').reprompt('What should I help with?').getResponse(); } };
const ErrorHandler = { canHandle() { return true; }, handle(handlerInput, error) { console.error('Alexa skill error', error?.name || 'Error'); return handlerInput.responseBuilder.speak('Something went wrong. Please try again.').getResponse(); } };

exports.handler = Alexa.SkillBuilders.custom()
  .addRequestHandlers(LaunchRequestHandler, AskJarvisIntentHandler, HelpIntentHandler, StopIntentHandler, FallbackIntentHandler)
  .addErrorHandlers(ErrorHandler)
  .lambda();
