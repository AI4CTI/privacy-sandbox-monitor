# Privacy Sandbox Monitor Extension

A Chrome extension that monitors Privacy Sandbox API usage across websites, providing real-time insights into how sites interact with Privacy Sandbox technologies.

## Features

- **Real-time API Monitoring**: Monitor Privacy Sandbox API calls as they happen
- **Smart Categorization**: Automatically categorizes API calls by functionality
- **User-friendly Interface**: Clean, draggable banner with beginner/expert modes
- **Data Export**: Export collected data to CSV for analysis
- **Pause/Resume**: Temporarily disable data collection
- **Cross-frame Support**: Works across iframes 

##  Monitored APIs

The extension intercepts and tracks the following Privacy Sandbox APIs:

### Protected Audience API 
- **`Navigator.joinAdInterestGroup`**: Adds user to advertising interest groups
- **`Navigator.runAdAuction`**: Conducts on-device ad auctions
- **`Navigator.updateAdInterestGroups`**: Updates existing interest group data
- **`Navigator.leaveAdInterestGroup`**: Removes user from interest groups

### Attribution Reporting API
- **`window.open`** (with attributionsrc): Opens links with attribution tracking
- **`fetch`** (with attributionReporting): Network requests with attribution data

### Topics API

- **`Document.browsingTopics`**: Retrieves user's advertising topics
- **`fetch`** (with browsingTopics): Includes topics in network requests

### Shared Storage API

- **`SharedStorage.set`**: Stores data in shared storage
- **`SharedStorage.get`**: Retrieves data from shared storage
- **`SharedStorage.append`**: Appends data to existing entries
- **`SharedStorage.clear`**: Clears all shared storage data
- **`SharedStorage.delete`**: Removes specific entries
- **`SharedStorage.batchUpdate`**: Performs multiple storage operations
- **`SharedStorage.createWorklet`**: Creates shared storage worklets
- **`SharedStorageWorklet.addModule`**: Adds modules to worklets

### Private State Tokens API
- **`Document.hasPrivateToken`**: Checks for anti-fraud tokens
- **`Document.hasRedemptionRecord`**: Verifies token redemption status
- **`fetch`** (with privateToken): Includes tokens in requests

### Related Website Sets API (First-Party Sets)
- **`Document.requestStorageAccess`**: Requests storage access
- **`Document.requestStorageAccessFor`**: Requests access for specific origins

### Federated Credential Management API (FedCM)
- **`CredentialsContainer.get`**: Retrieves federated credentials

### CHIPS API (Cookies Having Independent Partitioned State)
- **Cookie Analysis**: Monitors partitioned cookies with `partitionKey` attribute

### Special Fetch Monitoring
- **Attribution Reporting**: Fetch requests with `attributionReporting` flag
- **Browsing Topics**: Fetch requests with `browsingTopics` flag  
- **Private Tokens**: Fetch requests with `privateToken` flag
- **Shared Storage**: Fetch requests with `sharedStorageWritable` flag

## Installation

### Extension Setup

1. Clone this repository:
   ```bash
   git clone https://github.com/yo242/google_privacy_extension.git
   cd google_privacy_extension
   ```

2. Load the extension in Chrome:
   - Open Chrome and navigate to `chrome://extensions/`
   - Enable "Developer mode" (top right toggle)
   - Click "Load unpacked"
   - Select the `pai-extension` folder

### Backend Setup (Optional)

The extension can work standalone, but for data persistence you need the backend:

1. Navigate to the backend directory:
   ```bash
   cd pai-backend
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start the server:
   ```bash
   node server.js
   ```


##  Usage

### Basic Usage

1. **Activate Monitoring**: Click the extension icon in Chrome toolbar
2. **View Data**: The banner appears showing API usage in real-time
3. **Switch Modes**: Choose between "Beginner" (simplified) or "Expert" (detailed) view
4. **Export Data**: Click the CSV export button to download collected data
5. **Pause Collection**: Use the pause button to temporarily stop monitoring

### User Modes

#### Beginner Mode
- Simplified explanations of each API category
- Shows caller information grouped by category

#### Expert Mode
- Detailed function-level breakdown
- Complete API call counts
- Caller information


### Controls

- **Clear**: Remove all collected data
- **Export**: Download data as CSV file
- **Pause/Resume**: Control data collection
- **Theme**: Toggle between dark/light mode
- **Close**: Hide the banner

## Architecture

### Extension Components

- **`background.js`**: Service worker handling storage and communication
- **`injector.js`**: Content script injected into pages
- **`injected.js`**: Main tracking logic injected into page context
- **`banner.js`**: UI components and data visualization
- **`availabilityCheck.js`**: Checks for Privacy Sandbox API availability

### Backend Components (Optional)

- **`server.js`**: Express server handling API requests
- **`db.js`**: SQLite database operations

### Data Flow

1. APIs are intercepted by `injected.js` running in page context
2. Data is collected and stored locally
3. Banner displays real-time summary with `banner.js`
4. Optionally, data is sent to backend for persistence
5. Users can export data or analyze in real-time

##  Configuration

### Environment Variables

The backend server runs on `http://localhost:3000` by default. To change:

1. Update `API_BASE_URL` in `background.js`
2. Modify server port in `server.js`

### Database

Data is stored in SQLite database with two main tables:
- `logs`: Individual API calls with metadata
- `sites`: Site visit information with cookies

##  Data Collection

### Collected Information

For each API call:
- **Client ID**: Unique user identifier
- **Timestamp**: When the call occurred
- **API Name**: Which Privacy Sandbox API was called
- **Arguments**: Parameters passed to the API (sanitized)
- **URL**: Current page URL (without query parameters)
- **Referer**: Previous page URL
- **Caller**: JavaScript functions in the call stack
- **Visit ID**: Unique identifier for the browsing session

### Privacy Considerations

- **User Consent**: Extension explains data collection on installation
- **Local Storage**: Data primarily stored locally in browser
- **Anonymization**: Sensitive data is hashed or excluded
- **User Control**: Full control over data collection and export

### Common Issues

**Extension not tracking APIs:**
- Ensure Privacy Sandbox is enabled in Chrome flags

**Backend connection errors:**
- Confirm backend server is running on port 3000
- Verify API_BASE_URL matches server address

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature-name`
3. Make your changes
4. Test thoroughly
5. Submit a pull request


## Support

For issues, questions, or contributions:
- Open an issue on GitHub
- Check existing documentation
- Review Chrome's Privacy Sandbox developer resources

---

**Note**: This extension is for research and educational purposes.
