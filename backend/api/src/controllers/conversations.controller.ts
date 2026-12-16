// backend/api/src/controllers/conversations.controller.ts -> 	Handles conversation-related operations, such as retrieving or managing chat history.

import type { Request, Response } from "express";
import { pool } from "../config/db.js";

/* FUNCTION listConversations(request, response): Fetch the authenticated user's conversations, including the most recent message from each conversation.

    1. Get userId from authenticated request.

    2. IF userId does not exist:
           Return 401 - Authentication required.

    3. Query the conversations table.

    4. Select conversation details:
           - Conversation ID
           - Title
           - Created timestamp
           - Updated timestamp

    5. For each conversation:

           Find its latest message from the messages table.

           Match messages using:
               - conversation_id = conversation.id
               - message.user_id = conversation.user_id

           Sort messages by creation time, newest first.

           Select only the latest message content.

    6. Filter conversations:
           - user_id must match authenticated user.

    7. Sort conversations by updated_at, newest first.

    8. Limit the result to 100 conversations.

    9. Return 200 OK with the conversation list.
    
    */
export async function listConversations(request: Request, response: Response) {
  const userId = request.userId;
  if (!userId)
    return response.status(401).json({ error: "Authentication required." });

  const result = await pool.query(
    `SELECT conversation.id, conversation.title, conversation.created_at,
            conversation.updated_at,
            (SELECT message.content FROM messages AS message
             WHERE message.conversation_id = conversation.id
               AND message.user_id = conversation.user_id
             ORDER BY message.created_at DESC LIMIT 1) AS last_message
     FROM conversations AS conversation
     WHERE conversation.user_id = $1
     ORDER BY conversation.updated_at DESC
     LIMIT 100`,
    [userId],
  );

  return response.json({ conversations: result.rows });
}

/* FUNCTION getConversation(request, response): Retrieve one conversation, all its messages, and the source citations associated with each message.

    1. Get userId from authenticated request.

    2. IF userId does not exist:
           Return 401 - Authentication required.

    3. Get conversationId from request parameters.

    4. Query the conversations table using:
           - Conversation ID
           - Authenticated user ID

    5. IF conversation does not exist:
           Return 404 - Conversation not found.

    6. Query the messages table.

       Retrieve messages where:
           - conversation_id = requested conversation ID
           - user_id = authenticated user ID

    7. For every message, retrieve its citations.

       LEFT JOIN the citations table using:
           - message_id
           - matching user_id

    8. JOIN document_versions using:
           - Version ID
           - Matching user ID
           - Version status must be ready.

    9. JOIN documents using:
           - Document ID
           - Matching user ID
           - Document's active_version_id must match
             the cited version ID.
           - Document must not be deleted.
           - Document status must be ready.

   10. Retrieve citation information:
           - Document ID
           - Filename
           - Starting page
           - Ending page
           - Supporting quote

   11. Group citation records by message.

   12. If a message has no valid citations:
           Return an empty citation array.

   13. Sort messages by creation time, oldest first.

   14. Return 200 OK containing:
           - Conversation details
           - Complete ordered message history
           - Citations associated with each message.
           
           */
export async function getConversation(request: Request, response: Response) {
  const userId = request.userId;
  if (!userId)
    return response.status(401).json({ error: "Authentication required." });

  const conversation = await pool.query(
    `SELECT id, title, created_at, updated_at
     FROM conversations WHERE id = $1 AND user_id = $2`,
    [request.params.id, userId],
  );

  if (!conversation.rows[0]) {
    return response.status(404).json({ error: "Conversation not found." });
  }

  const messages = await pool.query(
    `SELECT message.id, message.role, message.content, message.status,
            message.created_at,
            COALESCE(
              json_agg(
                json_build_object(
                  'documentId', document.id,
                  'filename', document.filename,
                  'pageStart', citation.page_start,
                  'pageEnd', citation.page_end,
                  'quote', citation.quote
                ) ORDER BY citation.created_at
              ) FILTER (WHERE citation.id IS NOT NULL AND document.id IS NOT NULL),
              '[]'::json
            ) AS citations
     FROM messages AS message
     LEFT JOIN citations AS citation
       ON citation.message_id = message.id AND citation.user_id = message.user_id
     LEFT JOIN document_versions AS version
       ON version.id = citation.document_version_id
      AND version.user_id = citation.user_id
      AND version.status = 'ready'
     LEFT JOIN documents AS document
       ON document.id = version.document_id
      AND document.user_id = version.user_id
      AND document.active_version_id = version.id
      AND document.deleted_at IS NULL
      AND document.status = 'ready'
     WHERE message.conversation_id = $1 AND message.user_id = $2
     GROUP BY message.id
     ORDER BY message.created_at`,
    [request.params.id, userId],
  );

  return response.json({
    conversation: conversation.rows[0],
    messages: messages.rows,
  });
}
